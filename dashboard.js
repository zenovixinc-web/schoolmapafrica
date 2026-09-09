const dashboardContent = document.querySelector("#dashboard-content");
const dashboardLoading = document.querySelector("#dashboard-loading");
const dashboardEmpty = document.querySelector("#dashboard-empty");
const dashboardError = document.querySelector("#dashboard-error");
const logoutButton = document.querySelector("#logout-button");
const paymentButton = document.querySelector("#payment-button");

function setText(id, value) {
  document.querySelector(`#${id}`).textContent = value || "—";
}

function titleCase(value) {
  return String(value || "").replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value) {
  return value
    ? new Intl.DateTimeFormat("en-GH", { dateStyle: "long" }).format(new Date(value))
    : "—";
}

async function loadDashboard() {
  const { user, error: userError } = await window.schoolMapAuth.currentUser();
  if (userError || !user) {
    window.location.href = "login.html";
    return;
  }

  const { data: submission, error } = await window.schoolMapAuth.submission();
  dashboardLoading.hidden = true;
  if (error) {
    dashboardError.textContent = "We could not load your project. Please refresh and try again.";
    dashboardError.hidden = false;
    return;
  }
  if (!submission) {
    dashboardEmpty.hidden = false;
    return;
  }

  setText("admin-name", submission.admin_name);
  setText("project-status", titleCase(submission.status));
  setText("package-name", `${submission.package_name}${submission.video_addon ? " + Video" : ""}`);
  setText("package-note", submission.video_addon ? "Website package plus school video footage." : "Your selected website package.");
  setText("payment-status", titleCase(submission.payment_status));
  if (submission.payment_status !== "paid") paymentButton.hidden = false;
  setText("school-name", submission.school_name);
  setText("school-location", [submission.city, submission.country].filter(Boolean).join(", "));
  setText("school-type", submission.school_type);
  setText("student-count", submission.students ? submission.students.toLocaleString("en-GH") : "Not provided");
  setText("project-overview", submission.status === "new"
    ? "We have received your school information and will contact you with the next steps."
    : "Our team is reviewing your school project and will keep this dashboard updated.");
  setText("submitted-date", formatDate(submission.created_at));
  setText("materials-count", `${submission.logo_path ? 1 : 0} logo + ${(submission.photo_paths || []).length} photos`);
  setText("video-status", submission.video_addon ? "Selected · GHS 800" : "Not selected");
  setText("contact-email", submission.email);
  dashboardContent.hidden = false;
}

logoutButton.addEventListener("click", async () => {
  await window.schoolMapAuth.signOut();
  window.location.href = "login.html";
});

paymentButton.addEventListener("click", async () => {
  paymentButton.disabled = true;
  paymentButton.innerHTML = "Opening checkout…";
  const { data, error } = await window.schoolMapAuth.startPayment();
  if (error || !data?.authorization_url) {
    paymentButton.disabled = false;
    paymentButton.innerHTML = "Try payment again <span>→</span>";
    dashboardError.textContent = error?.message || "Payment checkout could not be started.";
    dashboardError.hidden = false;
    return;
  }
  window.location.href = data.authorization_url;
});

loadDashboard();
