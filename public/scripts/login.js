import { loginUser } from "./auth.js";

const form = document.getElementById("login-form");

form.addEventListener("submit", async (e) => {
  e.preventDefault();

  const email = form["email"].value.trim();
  const password = form["password"].value;

  try {
    await loginUser(email, password);
    window.location.href = "/dashboard.html";
  } catch (err) {
    alert("Login failed: " + err.message);
  }
});
