const loginForm = document.querySelector("#login-form");
const loginError = document.querySelector("#login-error");

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = loginForm.querySelector("button");
  button.disabled = true;
  button.innerHTML = "Logging in…";
  loginError.hidden = true;

  const { error } = await window.schoolMapAuth.signIn(
    loginForm.elements.email.value.trim(),
    loginForm.elements.password.value,
  );

  if (error) {
    loginError.textContent = "The email or password is incorrect. Please try again.";
    loginError.hidden = false;
    button.disabled = false;
    button.innerHTML = "Log in <span>→</span>";
    return;
  }
  window.location.href = "dashboard.html";
});
