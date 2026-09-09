import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const packagePrices = {
  Starter: 100000,
  Standard: 200000,
  Premium: 500000,
};
const videoAddonPrice = 80000;

async function sign(payload: string, secret: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let result = 0;
  for (let index = 0; index < left.length; index += 1) {
    result |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return result === 0;
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });

  try {
    const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
    if (!secret) return new Response("Webhook is not configured", { status: 503 });

    const rawBody = await request.text();
    const receivedSignature = request.headers.get("x-paystack-signature") || "";
    const expectedSignature = await sign(rawBody, secret);
    if (!timingSafeEqual(receivedSignature, expectedSignature)) {
      return new Response("Invalid signature", { status: 401 });
    }

    const event = JSON.parse(rawBody);
    if (event.event !== "charge.success") return new Response("ok");

    const transaction = event.data;
    const reference = transaction?.reference;
    const submissionId = transaction?.metadata?.submission_id;
    if (!reference || !submissionId) return new Response("Missing transaction metadata", { status: 400 });
    if (transaction.status !== "success" || transaction.currency !== "GHS") {
      return new Response("Invalid transaction", { status: 400 });
    }

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { autoRefreshToken: false, persistSession: false } },
    );
    const { data: submission, error: submissionError } = await admin
      .from("school_submissions")
      .select("id, package_name, video_addon, payment_reference")
      .eq("id", submissionId)
      .single();
    if (submissionError || !submission || submission.payment_reference !== reference) {
      return new Response("Submission not found", { status: 404 });
    }

    const packagePrice = packagePrices[submission.package_name as keyof typeof packagePrices];
    const expectedAmount = packagePrice + (submission.video_addon ? videoAddonPrice : 0);
    if (!packagePrice || transaction.amount !== expectedAmount) {
      return new Response("Invalid transaction amount", { status: 400 });
    }

    const { error: updateError } = await admin
      .from("school_submissions")
      .update({ payment_status: "paid" })
      .eq("id", submission.id);
    if (updateError) throw updateError;

    return new Response("ok");
  } catch (error) {
    console.error("Paystack webhook failed", error);
    return new Response("Webhook processing failed", { status: 500 });
  }
});
