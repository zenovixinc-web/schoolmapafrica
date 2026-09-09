import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const packagePrices = {
  Starter: 70000,
  Standard: 200000,
  Premium: 500000,
};
const videoAddonPrice = 80000;

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Only POST requests are accepted." }, 405);

  try {
    const token = request.headers.get("Authorization")?.replace("Bearer ", "");
    if (!token) return json({ error: "You must be logged in to verify payment." }, 401);
    const { reference } = await request.json();
    if (!reference || typeof reference !== "string") return json({ error: "Payment reference is required." }, 400);

    const paystackKey = Deno.env.get("PAYSTACK_SECRET_KEY");
    if (!paystackKey) return json({ error: "Payment service is not configured." }, 503);

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { autoRefreshToken: false, persistSession: false } },
    );
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return json({ error: "Your login session has expired." }, 401);

    const { data: submission, error: submissionError } = await admin
      .from("school_submissions")
      .select("id, package_name, video_addon, payment_status")
      .eq("auth_user_id", authData.user.id)
      .eq("payment_reference", reference)
      .single();
    if (submissionError || !submission) return json({ error: "Payment reference was not found." }, 404);
    if (submission.payment_status === "paid") return json({ ok: true, paid: true });

    const paystackResponse = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${paystackKey}` },
    });
    const paystackBody = await paystackResponse.json();
    const packagePrice = packagePrices[submission.package_name as keyof typeof packagePrices];
    const expectedAmount = packagePrice + (submission.video_addon ? videoAddonPrice : 0);
    const isPaid = paystackResponse.ok
      && paystackBody.status
      && paystackBody.data?.status === "success"
      && paystackBody.data?.currency === "GHS"
      && paystackBody.data?.amount === expectedAmount;

    if (!isPaid) return json({ error: "Payment has not been confirmed." }, 400);

    const { error: updateError } = await admin
      .from("school_submissions")
      .update({ payment_status: "paid" })
      .eq("id", submission.id);
    if (updateError) throw updateError;

    return json({ ok: true, paid: true });
  } catch (error) {
    console.error("Payment verification failed", error);
    return json({ error: "We could not verify payment. Please try again." }, 400);
  }
});
