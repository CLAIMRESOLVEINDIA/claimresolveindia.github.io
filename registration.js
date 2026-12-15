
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

onAuthStateChanged(auth, (user) => {

  currentUser = user;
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
