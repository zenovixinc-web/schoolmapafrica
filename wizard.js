const form = document.querySelector("#signup-form");
const steps = [...document.querySelectorAll(".wizard-step")];
const progressBar = document.querySelector("#progress-bar");
const stepLabel = document.querySelector("#step-label");
const backButton = document.querySelector("#back-button");
const nextButton = document.querySelector("#next-button");
const actions = document.querySelector("#wizard-actions");
const submitError = document.querySelector("#submit-error");
let currentStep = 0;

const packageFromUrl = new URLSearchParams(window.location.search).get("package");
if (packageFromUrl) {
  const packageField = form.querySelector(
    `input[name="package"][value="${packageFromUrl.charAt(0).toUpperCase() + packageFromUrl.slice(1).toLowerCase()}"]`,
  );
  if (packageField) packageField.checked = true;
}

function selectedPackage() {
  return form.querySelector('input[name="package"]:checked')?.value || "Standard";
}

function isValidStep() {
  const current = steps[currentStep];
  const required = [...current.querySelectorAll("[required]")];
  return required.every((field) => {
    if (field.type === "radio") {
      return current.querySelector(`input[name="${field.name}"]:checked`);
    }
    return field.checkValidity();
  });
}

function renderStep() {
  steps.forEach((step, index) => step.classList.toggle("active", index === currentStep));
  const percent = ((currentStep + 1) / steps.length) * 100;
  progressBar.style.width = `${percent}%`;
  stepLabel.textContent = `Step ${currentStep + 1} of ${steps.length}`;
  backButton.disabled = currentStep === 0;
  nextButton.innerHTML = currentStep === steps.length - 2
    ? "Submit request <span>→</span>"
    : "Continue <span>→</span>";
  if (currentStep === steps.length - 1) actions.style.display = "none";

  const packageReview = document.querySelector("#review-package");
  if (packageReview) {
    const prices = { Starter: "GHS 1,000", Standard: "GHS 2,000", Premium: "GHS 5,000" };
    const addon = form.elements.videoAddon?.checked ? " + School video footage · GHS 800" : "";
    packageReview.textContent = `${selectedPackage()} · ${prices[selectedPackage()]}${addon}`;
  }
}

function validateUploads() {
  const maxSingleFileSize = 20 * 1024 * 1024;
  const maxTotalFileSize = 50 * 1024 * 1024;
  const photoFiles = [...form.elements.photos.files];
  if (photoFiles.length > 10) {
    throw new Error("Please select no more than 10 school photos.");
  }
  const files = [...form.querySelectorAll('input[type="file"]')].flatMap((field) => [...field.files]);
  const oversized = files.find((file) => file.size > maxSingleFileSize);
  const totalSize = files.reduce((total, file) => total + file.size, 0);

  if (oversized) {
    throw new Error(`${oversized.name} is too large. Each file must be 20 MB or smaller.`);
  }
  if (totalSize > maxTotalFileSize) {
    throw new Error("Your uploads are too large. Please keep all files together under 50 MB.");
  }
}

async function submitSchoolEnquiry() {
  const endpoint = window.SCHOOLMAP_SUBMISSION_URL;
  if (!endpoint) throw new Error("Submission service is not configured.");
  validateUploads();

  const result = await fetch(endpoint, {
    method: "POST",
    body: new FormData(form),
  });
  const body = await result.json().catch(() => ({}));
  if (!result.ok || !body.ok) {
    throw new Error(body.error || "We could not send your enquiry.");
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!isValidStep()) {
    form.querySelector(".active :invalid")?.reportValidity();
    return;
  }
  if (currentStep < steps.length - 2) {
    currentStep += 1;
    renderStep();
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  nextButton.disabled = true;
  nextButton.innerHTML = "Sending…";
  submitError.hidden = true;
  try {
    await submitSchoolEnquiry();
    const email = form.elements.email?.value || "your email address";
    const { error: loginError } = await window.schoolMapAuth.signIn(
      email,
      form.elements.password.value,
    );
    if (loginError) console.warn("Account created; automatic sign-in failed.", loginError);
    document.querySelector("#confirmation-email").textContent = email;
    currentStep = steps.length - 1;
    renderStep();
    window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (error) {
    submitError.textContent = error.message;
    submitError.hidden = false;
  } finally {
    nextButton.disabled = false;
    if (currentStep !== steps.length - 1) nextButton.innerHTML = "Submit request <span>→</span>";
  }
});

backButton.addEventListener("click", () => {
  if (currentStep === 0) return;
  currentStep -= 1;
  renderStep();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

form.querySelectorAll("input, select, textarea").forEach((field) => {
  field.addEventListener("input", () => {
    if (field.checkValidity()) field.removeAttribute("aria-invalid");
  });
});

renderStep();
