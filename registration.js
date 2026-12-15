
import { auth } from "./firebase-config.js";

import {
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

const GATEWAY_URL =
  "https://script.google.com/macros/s/AKfycbylAfEbhIhQeuj8DAMKB8a3dpS9t8RtFQRhvCuOow7_qlf7_k5D6qMFYvlfm3XBcHhn/exec";

const form = document.getElementById("registrationForm");
const result = document.getElementById("result");
const button = form.querySelector('button[type="submit"]');

const service = location.pathname.endsWith(
  "claim-review-registration.html"
) ? "REVIEW" : "HOSPITAL";

let currentUser = null;
const memberMode =
  new URLSearchParams(location.search)
    .get("member") === "1";

const registrationPayment =
  document.getElementById("registrationPayment");

const memberPayment =
  document.getElementById("memberPayment");

if (memberMode) {
  registrationPayment.hidden = true;
  memberPayment.hidden = true;
}
function showResult(message, success) {

  result.style.background = success
    ? "#e8f5e9" : "#fff3cd";

  result.style.color = success
    ? "#00865f" : "#92400e";

  result.style.padding = "20px";
  result.style.borderRadius = "10px";
  result.style.fontWeight = "bold";
  result.style.textAlign = "center";

  result.textContent = message;

}

button.disabled = true;

onAuthStateChanged(auth, async (user) => {

  currentUser = user;
button.disabled = true;

if (memberMode) {

  if (!user) {
    location.replace("./customer-login.html");
    return;
  }

  showResult("Verifying your membership...", true);

  try {

    const idToken = await user.getIdToken();

    const response = await fetch(GATEWAY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain;charset=UTF-8"
      },
      credentials: "omit",
      redirect: "follow",
      body: JSON.stringify({
        action: "CUSTOMER_DASHBOARD",
        idToken: idToken
      })
    });

    if (!response.ok) {
      throw new Error("Connection failed.");
    }

    const data = await response.json();

    if (
      data.success !== true ||
      data.profile?.customerId !== user.uid ||
      data.profile?.membershipStatus !== "ACTIVE" ||
      auth.currentUser?.uid !== user.uid
    ) {
      throw new Error("Active membership required.");
    }

    registrationPayment.hidden = true;
    memberPayment.hidden = false;

    const email = document.getElementById("emailAddress");

    email.value = user.email;
    email.readOnly = true;

    const backLink =
      document.querySelector('a[href="index.html"]');

    if (backLink) {
      backLink.href = "./customer-dashboard.html";
      backLink.textContent = "← Back to Dashboard";
    }

    const firstStep = document.querySelector(".steps .step");

    if (firstStep && service === "REVIEW") {
      firstStep.innerHTML =
        '<div class="number">1</div>Register ₹0';
    }

    button.textContent = "REGISTER NEW CLAIM";

    showResult(
      "Active membership verified. No registration payment required. TEST MODE ONLY.",
      true
    );

  } catch (error) {

    memberPayment.hidden = true;

    showResult(
      "Unable to verify active membership. Please return to your dashboard.",
      false
    );

  }

  return;
}

button.disabled = false;

  if (!user) {

    showResult(
      "TEST MODE: Please sign in using your authorised demo account before submitting.",
      false
    );

  } else {

    showResult(
      "Demo session detected. Use fictional information only.",
      true
    );

  }

});

form.addEventListener("submit", async (event) => {

  event.preventDefault();
  if (memberMode) {
  return;
}

  if (!currentUser) {

    window.location.href = "customer-login.html";
    return;

  }

  const consent = form.querySelector(
    '[name="consent"]'
  ).checked;

  if (!consent) {

    showResult("Please confirm demo consent.", false);
    return;

  }

  const claimType = service === "REVIEW"
    ? document.getElementById("claimType").value
    : "REJECTED";

  button.disabled = true;
  button.textContent = "PROCESSING DEMO REGISTRATION...";

  try {

    const idToken = await currentUser.getIdToken();

    const response = await fetch(GATEWAY_URL, {

      method: "POST",

      headers: {
        "Content-Type": "text/plain;charset=UTF-8"
      },

      credentials: "omit",
      redirect: "follow",

      body: JSON.stringify({

        action: "DEMO_REGISTER",
        idToken: idToken,
        service: service,
        claimType: claimType,
        consent: consent

      })

    });

    if (!response.ok) {
      throw new Error("Connection failed.");
    }

    const data = await response.json();

    if (
      data.success !== true ||
      data.mode !== "TEST" ||
      !data.leadId
    ) {
      throw new Error("Registration failed.");
    }

    showResult(
      "DEMO REGISTRATION SUCCESSFUL!" +
      "\nLead ID: " + data.leadId +
      "\nPayment Status: " + data.paymentStatus +
      "\nNo real payment processed.",
      true
    );

    result.style.whiteSpace = "pre-line";

    result.scrollIntoView({
      behavior: "smooth",
      block: "center"
    });

  } catch (error) {

    showResult(
      "Unable to complete demo registration. Check your account and registration records before retrying.",
      false
    );

  } finally {

    button.disabled = false;
    button.textContent = "TEST REGISTRATION";

  }

});
