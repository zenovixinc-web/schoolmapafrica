const schoolMapClient = window.supabase.createClient(
  window.SCHOOLMAP_SUPABASE_URL,
  window.SCHOOLMAP_SUPABASE_KEY,
);

window.schoolMapAuth = {
  client: schoolMapClient,
  async signIn(email, password) {
    return schoolMapClient.auth.signInWithPassword({ email, password });
  },
  async signOut() {
    return schoolMapClient.auth.signOut();
  },
  async currentUser() {
    const { data, error } = await schoolMapClient.auth.getUser();
    return { user: data.user, error };
  },
  async submission() {
    return schoolMapClient
      .from("school_submissions")
      .select("id, admin_name, email, phone, role, school_name, school_type, city, country, founded, students, package_name, video_addon, about, school_phone, school_email, address, programmes, admissions, social_links, logo_path, photo_paths, status, payment_status, payment_reference, created_at")
      .maybeSingle();
  },
  async uploadFile(submissionId, kind, index, file) {
    const body = new FormData();
    body.append("submissionId", submissionId);
    body.append("kind", kind);
    body.append("index", String(index));
    body.append("file", file);
    return schoolMapClient.functions.invoke("upload-school-file", { body });
  },
  async completeSubmission() {
    return schoolMapClient.functions.invoke("complete-school-submission", { body: {} });
  },
  async startPayment() {
    return schoolMapClient.functions.invoke("initialize-payment", { body: {} });
  },
  async verifyPayment(reference) {
    return schoolMapClient.functions.invoke("verify-payment", {
      body: { reference },
    });
  },
};
