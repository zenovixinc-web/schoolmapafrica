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
    if (!token) return json({ error: "You must be logged in to make a payment." }, 401);

    const paystackKey = Deno.env.get("PAYSTACK_SECRET_KEY");
    const callbackUrl = Deno.env.get("PAYSTACK_CALLBACK_URL");
    if (!paystackKey || !callbackUrl) {
      return json({ error: "Payment service is not configured." }, 503);
    }

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { autoRefreshToken: false, persistSession: false } },
    );
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return json({ error: "Your login session has expired." }, 401);

    const { data: submission, error: submissionError } = await admin
      .from("school_submissions")
      .select("id, email, package_name, video_addon, payment_status")
      .eq("auth_user_id", authData.user.id)
      .single();
    if (submissionError || !submission) return json({ error: "School project not found." }, 404);
    if (submission.payment_status === "paid") return json({ ok: true, paid: true });

    const packagePrice = packagePrices[submission.package_name as keyof typeof packagePrices];
    if (!packagePrice) return json({ error: "The selected package has no valid price." }, 400);
    const amount = packagePrice + (submission.video_addon ? videoAddonPrice : 0);
    const reference = `SMA-${submission.id}-${crypto.randomUUID().slice(0, 8)}`;

    const paystackResponse = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${paystackKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: submission.email,
        amount,
        currency: "GHS",
        reference,
        callback_url: callbackUrl,
        metadata: { submission_id: submission.id },
      }),
    });
    const paystackBody = await paystackResponse.json();
    if (!paystackResponse.ok || !paystackBody.status || !paystackBody.data?.authorization_url) {
      console.error("Paystack initialization failed", paystackBody);
      return json({ error: "Payment checkout could not be started." }, 502);
    }

    const { error: updateError } = await admin
      .from("school_submissions")
      .update({ payment_status: "pending", payment_reference: reference })
      .eq("id", submission.id);
    if (updateError) throw updateError;

    return json({
      ok: true,
      authorization_url: paystackBody.data.authorization_url,
      reference,
    });
  } catch (error) {
    console.error("Payment initialization failed", error);
    return json({ error: "We could not start payment. Please try again." }, 400);
  }
});
