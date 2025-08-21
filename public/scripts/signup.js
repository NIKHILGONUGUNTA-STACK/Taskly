
import { signUpUser } from "./auth.js";

const form = document.getElementById("signup-form");

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = form["name"].value.trim();
  const email = form["email"].value.trim();
  const password = form["password"].value;

  try {
    await signUpUser(name, email, password);
    window.location.href = "/dashboard.html"; // redirect to dashboard
  } catch (err) {
    alert(err.message);
  }
});

