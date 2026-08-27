import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const bucket = "school-submissions";
const maxFileSize = 20 * 1024 * 1024;
const maxTotalFileSize = 50 * 1024 * 1024;
const allowedPackages = new Set(["Starter", "Standard", "Premium"]);

function response(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function text(form: FormData, name: string, required = false) {
  const value = String(form.get(name) ?? "").trim();
  if (required && !value) throw new Error(`${name} is required`);
  return value || null;
}

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

async function saveFile(
  admin: ReturnType<typeof createClient>,
  file: File,
  submissionId: string,
  label: string,
) {
  if (file.size === 0) return null;
  if (file.size > maxFileSize) throw new Error(`${label} is larger than 20 MB`);

  const extension = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
  const path = `${submissionId}/${label}-${crypto.randomUUID()}.${extension}`;
  const { error } = await admin.storage.from(bucket).upload(path, await file.arrayBuffer(), {
    contentType: file.type || "application/octet-stream",
    upsert: false,
  });
  if (error) throw error;
  return path;
}

async function signedFileUrl(admin: ReturnType<typeof createClient>, path: string | null) {
  if (!path) return null;
  const { data } = await admin.storage.from(bucket).createSignedUrl(path, 60 * 60 * 24 * 7);
  return data?.signedUrl ?? null;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return response({ error: "Only POST requests are accepted." }, 405);

  try {
    const form = await request.formData();

    // Honeypot field: real users never see or fill this field.
    if (String(form.get("website") ?? "").trim()) return response({ ok: true });

    const packageName = text(form, "package", true);
    if (!allowedPackages.has(packageName ?? "")) {
      return response({ error: "Please choose a valid package." }, 400);
    }

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { autoRefreshToken: false, persistSession: false } },
    );
    const adminName = text(form, "adminName", true);
    const email = text(form, "email", true);
    const password = text(form, "password", true);
    const logo = form.get("logo");
    const photos = form.getAll("photos").filter((item): item is File => item instanceof File);
    if (photos.length > 10) return response({ error: "Please upload no more than 10 school photos." }, 400);
    const uploadFiles = [logo instanceof File ? logo : null, ...photos].filter(Boolean) as File[];
    if (uploadFiles.reduce((total, file) => total + file.size, 0) > maxTotalFileSize) {
      throw new Error("Your uploads are too large. Please keep all files together under 50 MB.");
    }
    if ((password?.length ?? 0) < 6) throw new Error("Password must be at least 6 characters");
    const { data: authData, error: authError } = await admin.auth.admin.createUser({
      email: email!,
      password: password!,
      email_confirm: true,
      user_metadata: { full_name: adminName, role: text(form, "role") },
    });
    if (authError || !authData.user) {
      if (authError?.message.toLowerCase().includes("already")) {
        throw new Error("An account with this email already exists. Please log in instead.");
      }
      throw authError || new Error("Could not create your school account.");
    }
    const submissionId = crypto.randomUUID();
    const logoPath = logo instanceof File
      ? await saveFile(admin, logo, submissionId, "logo")
      : null;
    const photoPaths = [];
    for (const [index, photo] of photos.entries()) {
      const path = await saveFile(admin, photo, submissionId, `photo-${index + 1}`);
      if (path) photoPaths.push(path);
    }

    const submission = {
      id: submissionId,
      auth_user_id: authData.user.id,
      admin_name: adminName,
      email,
      phone: text(form, "phone", true),
      role: text(form, "role"),
      school_name: text(form, "schoolName", true),
      school_type: text(form, "schoolType"),
      city: text(form, "city"),
      country: text(form, "country"),
      founded: Number(text(form, "founded")) || null,
      students: Number(text(form, "students")) || null,
      gnaps_member: text(form, "gnaps"),
      package_name: packageName,
      video_addon: form.get("videoAddon") === "on",
      about: text(form, "about"),
      school_phone: text(form, "schoolPhone"),
      school_email: text(form, "schoolEmail"),
      address: text(form, "address"),
      programmes: text(form, "programmes"),
      admissions: text(form, "admissions"),
      social_links: text(form, "socialLinks"),
      logo_path: logoPath,
      photo_paths: photoPaths,
      submission_source: {
        origin: request.headers.get("origin"),
        user_agent: request.headers.get("user-agent"),
      },
    };

    const { error: insertError } = await admin.from("school_submissions").insert(submission);
    if (insertError) throw insertError;

    const fileUrls = [
      await signedFileUrl(admin, logoPath),
      ...await Promise.all(photoPaths.map((path) => signedFileUrl(admin, path))),
    ].filter(Boolean);
    const notificationEmail = Deno.env.get("NOTIFICATION_EMAIL") || "penuelhimself@gmail.com";
    const resendKey = Deno.env.get("RESEND_API_KEY");
    let emailSent = false;

    if (resendKey) {
      const emailHtml = `
        <h2>New SchoolMap Africa enquiry</h2>
        <p><strong>Package:</strong> ${escapeHtml(packageName)}${submission.video_addon ? " + school video footage (GHS 800)" : ""}</p>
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
        <h3>Details</h3>
        <p>${escapeHtml(submission.about) || "No description provided."}</p>
        ${fileUrls.length ? `<p><strong>Uploaded files:</strong><br>${fileUrls.map((url) => `<a href="${escapeHtml(url)}">${escapeHtml(url)}</a>`).join("<br>")}</p>` : ""}
      `;
      const emailResponse = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: Deno.env.get("FROM_EMAIL") || "SchoolMap Africa <onboarding@resend.dev>",
          to: [notificationEmail],
          reply_to: submission.email,
          subject: `New school enquiry — ${submission.school_name}`,
          html: emailHtml,
        }),
      });
      emailSent = emailResponse.ok;
      if (!emailSent) console.error("Resend rejected notification", await emailResponse.text());
    }

    return response({ ok: true, emailSent });
  } catch (error) {
    console.error("School submission failed", error);
    return response({ error: "We could not send your enquiry. Please try again." }, 400);
  }
});
