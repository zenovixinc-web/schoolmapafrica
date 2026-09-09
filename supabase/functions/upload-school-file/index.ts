import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const bucket = "school-submissions";
const maxFileSize = 20 * 1024 * 1024;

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
    if (!token) return json({ error: "You must be logged in to upload files." }, 401);

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { autoRefreshToken: false, persistSession: false } },
    );
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return json({ error: "Your login session has expired." }, 401);

    const form = await request.formData();
    const submissionId = String(form.get("submissionId") || "");
    const kind = String(form.get("kind") || "");
    const file = form.get("file");
    if (!submissionId || !["logo", "photo"].includes(kind) || !(file instanceof File)) {
      return json({ error: "The upload details are incomplete." }, 400);
    }
    if (file.size > maxFileSize) return json({ error: "Each file must be 20 MB or smaller." }, 400);
    if (!file.type.startsWith("image/")) return json({ error: "Only image files are accepted." }, 400);

    const { data: submission, error: submissionError } = await admin
      .from("school_submissions")
      .select("id, auth_user_id, photo_paths")
      .eq("id", submissionId)
      .eq("auth_user_id", authData.user.id)
      .single();
    if (submissionError || !submission) return json({ error: "School project not found." }, 404);

    const extension = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    const path = `${authData.user.id}/${submissionId}/${kind}-${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await admin.storage.from(bucket).upload(path, await file.arrayBuffer(), {
      contentType: file.type,
      upsert: false,
    });
    if (uploadError) throw uploadError;

    const update = kind === "logo"
      ? { logo_path: path }
      : { photo_paths: [...(submission.photo_paths || []), path] };
    const { error: updateError } = await admin
      .from("school_submissions")
      .update(update)
      .eq("id", submissionId)
      .eq("auth_user_id", authData.user.id);
    if (updateError) throw updateError;

    return json({ ok: true, path });
  } catch (error) {
    console.error("School file upload failed", error);
    return json({ error: "We could not upload that file. Please try again." }, 400);
  }
});
