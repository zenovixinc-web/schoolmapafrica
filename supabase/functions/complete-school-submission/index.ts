import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const bucket = "school-submissions";

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Only POST requests are accepted." }, 405);

  try {
    const token = request.headers.get("Authorization")?.replace("Bearer ", "");
    if (!token) return json({ error: "You must be logged in to complete the submission." }, 401);

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { autoRefreshToken: false, persistSession: false } },
    );
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return json({ error: "Your login session has expired." }, 401);

    const { data: submission, error: submissionError } = await admin
      .from("school_submissions")
      .select("*")
      .eq("auth_user_id", authData.user.id)
      .single();
    if (submissionError || !submission) return json({ error: "School project not found." }, 404);
    if (submission.notification_sent_at) return json({ ok: true, emailSent: true });

    const resendKey = Deno.env.get("RESEND_API_KEY");
    if (!resendKey) return json({ ok: true, emailSent: false });

    const filePaths = [submission.logo_path, ...(submission.photo_paths || [])].filter(Boolean);
    const fileUrls = await Promise.all(filePaths.map(async (path) => {
      const { data } = await admin.storage.from(bucket).createSignedUrl(path, 60 * 60 * 24 * 7);
      return data?.signedUrl ?? null;
    }));
    const filesHtml = fileUrls.filter(Boolean).length
      ? `<p><strong>Uploaded files:</strong><br>${fileUrls.filter(Boolean).map((url) => `<a href="${escapeHtml(url)}">${escapeHtml(url)}</a>`).join("<br>")}</p>`
      : "<p>No files were uploaded.</p>";
    const emailHtml = `
      <h2>New SchoolMap Africa enquiry</h2>
      <p><strong>Package:</strong> ${escapeHtml(submission.package_name)}${submission.video_addon ? " + school video footage (GHS 800)" : ""}</p>
      <h3>Contact</h3>
      <p><strong>Name:</strong> ${escapeHtml(submission.admin_name)}<br>
      <strong>Role:</strong> ${escapeHtml(submission.role)}<br>
      <strong>Email:</strong> ${escapeHtml(submission.email)}<br>
      <strong>Phone:</strong> ${escapeHtml(submission.phone)}</p>
      <h3>School</h3>
      <p><strong>Name:</strong> ${escapeHtml(submission.school_name)}<br>
      <strong>Type:</strong> ${escapeHtml(submission.school_type)}<br>
      <strong>Location:</strong> ${escapeHtml(submission.city)}, ${escapeHtml(submission.country)}<br>
      <strong>Students:</strong> ${escapeHtml(submission.students)}</p>
      <h3>School details</h3>
      <p><strong>About:</strong><br>${escapeHtml(submission.about) || "Not provided."}</p>
      <p><strong>Programmes:</strong><br>${escapeHtml(submission.programmes) || "Not provided."}</p>
      <p><strong>Admissions:</strong><br>${escapeHtml(submission.admissions) || "Not provided."}</p>
      <p><strong>Social links:</strong> ${escapeHtml(submission.social_links) || "Not provided."}</p>
      ${filesHtml}
    `;
    const emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: Deno.env.get("FROM_EMAIL") || "SchoolMap Africa <onboarding@resend.dev>",
        to: [Deno.env.get("NOTIFICATION_EMAIL") || "penuelhimself@gmail.com"],
        reply_to: submission.email,
        subject: `New school enquiry — ${submission.school_name}`,
        html: emailHtml,
      }),
    });
    if (!emailResponse.ok) {
      console.error("Resend rejected notification", await emailResponse.text());
      return json({ ok: true, emailSent: false });
    }

    await admin
      .from("school_submissions")
      .update({ notification_sent_at: new Date().toISOString() })
      .eq("id", submission.id);
    return json({ ok: true, emailSent: true });
  } catch (error) {
    console.error("School submission completion failed", error);
    return json({ error: "We could not complete your submission. Please try again." }, 400);
  }
});
