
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

const memberMode =
  new URLSearchParams(location.search)
    .get("member") === "1";

const registrationPayment =
  document.getElementById("registrationPayment");

const memberPayment =
  document.getElementById("memberPayment");

let currentUser = null;
let membershipVerified = false;
let submitting = false;
let submissionLocked = false;

button.disabled = true;

if (memberPayment) {
  memberPayment.hidden = true;
}

if (memberMode && registrationPayment) {
  registrationPayment.hidden = true;
}

// DISPLAY RESULT

function showResult(message, success) {

  result.style.background = success
    ? "#e8f5e9" : "#fff3cd";

  result.style.color = success
    ? "#00865f" : "#92400e";

  result.style.padding = "20px";
  result.style.borderRadius = "10px";
  result.style.fontWeight = "bold";
  result.style.textAlign = "center";
  result.style.whiteSpace = "pre-line";

  result.textContent = message;

}

// BACKEND CONNECTION

async function sendRequest(payload, user) {

  const idToken = await user.getIdToken();

  const response = await fetch(GATEWAY_URL, {

    method: "POST",

    headers: {
      "Content-Type": "text/plain;charset=UTF-8"
    },

    credentials: "omit",
    redirect: "follow",

    body: JSON.stringify({
      ...payload,
      idToken: idToken
    })

  });

  if (!response.ok) {
    throw new Error("Connection failed.");
  }

  return await response.json();

}

// CUSTOMER AUTHENTICATION

onAuthStateChanged(auth, async (user) => {

  currentUser = user;
  membershipVerified = false;
  button.disabled = true;

  if (memberMode && memberPayment) {
    memberPayment.hidden = true;
  }

  if (!user) {

    if (memberMode) {
      location.replace("./customer-login.html");
      return;
    }

    showResult(
      "Please sign in using your authorised demo account.",
      false
    );

    button.disabled = submitting || submissionLocked;

    return;

  }

  // NEW CUSTOMER DEMO MODE

  if (!memberMode) {

    showResult(
      "Demo session detected. Use fictional information only.",
      true
    );

    button.disabled = submitting || submissionLocked;

    return;

  }

  // EXISTING MEMBER VERIFICATION

  showResult("Verifying your membership...", true);

  try {

    const data = await sendRequest({

      action: "CUSTOMER_DASHBOARD"

    }, user);

    if (
      data.success !== true ||
      data.profile?.customerId !== user.uid ||
      data.profile?.membershipStatus !== "ACTIVE" ||
      auth.currentUser?.uid !== user.uid
    ) {
      throw new Error("Active membership required.");
    }

    if (!registrationPayment || !memberPayment) {
      throw new Error("Registration section unavailable.");
    }

    registrationPayment.hidden = true;
    memberPayment.hidden = false;

    const email =
      document.getElementById("emailAddress");

    email.value = user.email;
    email.readOnly = true;

    const emailNote =
      email.parentElement.querySelector("p");

    if (emailNote) {
      emailNote.textContent =
        "Your claim will be linked to your existing customer account.";
    }

    const backLink =
      document.querySelector('a[href="index.html"]');

    if (backLink) {

      backLink.href = "./customer-dashboard.html";

      backLink.textContent = "← Back to Dashboard";

    }

    const firstStep =
      document.querySelector(".steps .step");

    if (firstStep && service === "REVIEW") {

      firstStep.innerHTML =
        '<div class="number">1</div>Register ₹0';

    }

    membershipVerified = true;

    button.textContent = "REGISTER NEW CLAIM";

    button.disabled = submitting || submissionLocked;

    showResult(
      "Active membership verified.\n" +
      "Registration Charge: ₹0\n" +
      "TEST MODE — Use fictional information only.",
      true
    );

  } catch (error) {

    membershipVerified = false;

    button.disabled = true;

    if (memberPayment) {
      memberPayment.hidden = true;
    }

    showResult(
      "Unable to verify active membership. Please return to your dashboard.",
      false
    );

  }

});

// FORM SUBMISSION

form.addEventListener("submit", async (event) => {

  event.preventDefault();

  if (submitting || submissionLocked) {
    return;
  }

  if (!currentUser) {

    location.href = "./customer-login.html";

    return;

  }

  if (memberMode && !membershipVerified) {

    showResult(
      "Active membership verification required.",
      false
    );

    return;

  }

  if (!form.reportValidity()) {
    return;
  }

  const consent =
    form.querySelector('[name="consent"]').checked;

  if (!consent) {

    showResult("Please confirm demo consent.", false);

    return;

  }

  const formData = new FormData(form);

  function field(name) {

    return String(formData.get(name) || "").trim();

  }

  const claimType = service === "REVIEW"
    ? field("claimType")
    : "REJECTED";

  const payload = {

    action: memberMode
      ? "DEMO_NEW_CLAIM"
      : "DEMO_REGISTER",

    service: service,

    claimType: claimType,

    consent: true

  };

  if (memberMode) {

    Object.assign(payload, {

      policyHolderName: field("policyHolderName"),

      patientName: field("patientName"),

      hospitalName: field("hospitalName"),

      hospitalAddress: field("hospitalAddress"),

      mobileNumber: field("mobileNumber"),

      admissionDate: field("admissionDate"),

      diagnosis: field("diagnosis"),

      policyNumber: field("policyNumber"),

      doctorName: field("doctorName")

    });

  }

  submitting = true;
  button.disabled = true;

  button.textContent = "PROCESSING REGISTRATION...";

  const submittingUser = currentUser;

  try {

    const data = await sendRequest(
      payload,
      submittingUser
    );

    if (
      data.success !== true ||
      data.mode !== "TEST" ||
      !data.leadId
    ) {
      throw new Error("Registration response unavailable.");
    }

    if (memberMode && (

      data.customerId !== submittingUser.uid ||

      Number(data.registrationFee) !== 0 ||

      data.paymentStatus !== "NOT REQUIRED"

    )) {

      throw new Error("Invalid member registration response.");

    }

    if (auth.currentUser?.uid !== submittingUser.uid) {
      throw new Error("Session changed.");
    }

    submissionLocked = true;

    if (memberMode) {

      showResult(

        "CLAIM REGISTERED SUCCESSFULLY!\n\n" +

        "Lead ID: " + data.leadId + "\n" +

        "Customer ID: " + data.customerId + "\n" +

        "Registration Fee: ₹0\n" +

        "Payment Status: " + data.paymentStatus + "\n\n" +

        "Your demo claim has been registered.",

        true

      );

      const dashboardLink =
        document.createElement("a");

      dashboardLink.href =
        "./customer-dashboard.html";

      dashboardLink.textContent =
        "RETURN TO DASHBOARD";

      dashboardLink.style.display = "block";

      dashboardLink.style.marginTop = "20px";

      result.appendChild(dashboardLink);

    } else {

      showResult(

        "DEMO REGISTRATION SUCCESSFUL!\n\n" +

        "Lead ID: " + data.leadId + "\n" +

        "Payment Status: " + data.paymentStatus + "\n" +

        "No real payment processed.",

        true

      );

    }

    button.textContent = "REGISTRATION COMPLETED";

  } catch (error) {

    submissionLocked = true;

    showResult(

      "Registration could not be confirmed.\n" +

      "Check your dashboard or registration records before retrying.\n" +

      "Do not submit the same claim again.",

      false

    );

    button.textContent = "CHECK REGISTRATION STATUS";

  } finally {

    submitting = false;

    button.disabled =
      submissionLocked ||
      !currentUser ||
      (memberMode && !membershipVerified);

    result.scrollIntoView({

      behavior: "smooth",

      block: "center"

    });

  }

});
