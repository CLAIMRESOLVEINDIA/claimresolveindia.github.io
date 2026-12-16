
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


/* STEP 69 — authenticated multi-document TEST registration */
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_SESSION_BYTES = 200 * 1024 * 1024;
const documentCategories = service === "HOSPITAL"
  ? [["policyCopy", true, "Policy copy"]]
  : [
      ["policyCopy", true, "Policy copy"],
      ["rejectionLetter", true, "Rejection / settlement letter"],
      ["dischargeSummary", true, "Discharge summary"],
      ["mainBill", true, "Main hospital bill"],
      ["otherBill", false, "Other bills"],
      ["otherFile", false, "Other documents"]
    ];

let documentInputs = [];
let memberAttempt = null;
let lockedControls = [];
let restartButton = null;

function enableMemberDocuments() {
  if (documentInputs.length) {
    if (!memberAttempt && !submissionLocked) {
      documentInputs.forEach(({input}) => { input.disabled = false; });
    }
    return;
  }

  // The hospital page has an originally unnamed, disabled file input.
  // Target only its insurance section; never enable the payment screenshot.
  const hospitalSection = service === "HOSPITAL"
    ? form.elements.namedItem("policyNumber")?.closest(".section")
    : null;

  documentInputs = documentCategories.map(([category, required, label]) => {
    const input = service === "HOSPITAL"
      ? hospitalSection?.querySelector('input[type="file"]')
      : document.getElementById(category);
    if (!input) throw new Error("Document input unavailable.");
    input.id = category;
    input.name = category;
    input.multiple = true;
    input.accept = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";
    input.required = required;
    input.disabled = false;

    if (hospitalSection) {
      const previous = input.previousElementSibling;
      if (previous?.tagName === "LABEL") {
        previous.htmlFor = category;
        previous.textContent = label + " *";
      }
    }

    return {category, required, label, input};
  });

  const section = documentInputs[0].input.closest(".section");
  const note = Array.from(section.querySelectorAll("p")).find(p =>
    p.textContent.includes("Document upload"));
  const message = "Select multiple fictional PDF, JPG or PNG documents. " +
    "Up to 10 MB per file, 20 files per category, 50 files and 200 MB per claim. " +
    "Do not upload genuine patient records.";
  if (note) note.textContent = message;
  else {
    const info = document.createElement("p");
    info.textContent = message;
    section.prepend(info);
  }

  restartButton = document.createElement("button");
  restartButton.type = "button";
  restartButton.textContent = "Cancel upload session and choose files again";
  restartButton.style.marginTop = "12px";
  restartButton.hidden = true;
  restartButton.addEventListener("click", cancelMemberAttempt);
  button.insertAdjacentElement("afterend", restartButton);
}

function uploadMimeType(file) {
  const mime = String(file.type || "").toLowerCase();
  if (["application/pdf", "image/jpeg", "image/png"].includes(mime)) return mime;
  if (mime && mime !== "application/octet-stream") throw new Error("Unsupported file type.");
  const ext = String(file.name).split(".").pop().toLowerCase();
  const allowed = {pdf:"application/pdf",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png"};
  if (!allowed[ext]) throw new Error("Unsupported file type.");
  return allowed[ext];
}

function makeMemberAttempt(payload, user) {
  if (!documentInputs.length) throw new Error("Document selection unavailable.");
  const docs = [];
  let totalBytes = 0;
  for (const {category, required, label, input} of documentInputs) {
    const files = Array.from(input.files || []);
    if (required && !files.length) throw new Error("Please select " + label + ".");
    if (files.length > 20) throw new Error(label + ": maximum 20 files.");
    for (const file of files) {
      if (!file.size || file.size > MAX_FILE_BYTES) {
        throw new Error(label + ": each file must be between 1 byte and 10 MB.");
      }
      totalBytes += file.size;
      docs.push({category, file, mimeType:uploadMimeType(file), documentId:crypto.randomUUID()});
    }
  }
  if (docs.length > 50 || totalBytes > MAX_SESSION_BYTES) {
    throw new Error("Maximum 50 files and 200 MB per claim.");
  }

  const {action, service: ignoredService, ...fields} = payload;
  return {
    userId: user.uid,
    sessionId: crypto.randomUUID(),
    fields,
    documents: docs,
    phase: "UPLOAD"
  };
}

function readBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const value = String(reader.result || "");
      const comma = value.indexOf(",");
      if (comma === -1) reject(new Error("File read failed."));
      else resolve(value.slice(comma + 1));
    };
    reader.onerror = () => reject(new Error("File read failed."));
    reader.onabort = () => reject(new Error("File read interrupted."));
    reader.readAsDataURL(file);
  });
}

function freezeMemberForm() {
  lockedControls = Array.from(form.querySelectorAll("input, textarea, select"))
    .map(el => ({el, disabled:el.disabled}));
  lockedControls.forEach(({el}) => { el.disabled = true; });
}

function unfreezeMemberForm() {
  lockedControls.forEach(({el, disabled}) => { el.disabled = disabled; });
  lockedControls = [];
}

function verifyUploadView(data, attempt) {
  if (!data || data.success !== true || data.mode !== "TEST" ||
      data.sessionId !== attempt.sessionId || data.service !== service ||
      !Array.isArray(data.documents)) {
    throw new Error("Upload session could not be confirmed.");
  }
  return data;
}

async function sessionRequest(action, attempt, user, extra = {}) {
  if (auth.currentUser?.uid !== user.uid || attempt.userId !== user.uid) {
    throw new Error("Customer session changed.");
  }
  const response = await sendRequest({action, sessionId:attempt.sessionId, ...extra}, user);
  if (auth.currentUser?.uid !== user.uid) throw new Error("Customer session changed.");
  return response;
}

function finishMemberClaim(data, attempt, user) {
  if (data?.success !== true || data.mode !== "TEST" ||
      data.sessionStatus !== "COMPLETED" || data.sessionId !== attempt.sessionId ||
      data.service !== service || !data.leadId || data.customerId !== user.uid ||
      Number(data.registrationFee) !== 0 || data.paymentStatus !== "NOT REQUIRED") {
    throw new Error("Claim registration result could not be confirmed.");
  }
  submissionLocked = true;
  memberAttempt = null;
  restartButton.hidden = true;
  showResult(
    "CLAIM REGISTERED SUCCESSFULLY!\n\n" +
    "Lead ID: " + data.leadId + "\n" +
    "Registration Charge: ₹0\n" +
    "Payment Status: " + data.paymentStatus + "\n\n" +
    "Your fictional documents and demo claim have been registered.",
    true
  );
  const link = document.createElement("a");
  link.href = "./customer-dashboard.html";
  link.textContent = "RETURN TO DASHBOARD";
  link.style.display = "block";
  link.style.marginTop = "20px";
  result.appendChild(link);
  button.textContent = "REGISTRATION COMPLETED";
}

async function finalizeMemberAttempt(attempt, user) {
  // A completed session returns its original lead. Never start a new session
  // merely because the response to a finalization request was lost.
  attempt.phase = "FINALIZE_PENDING";
  button.textContent = "REGISTERING CLAIM...";
  showResult("All documents uploaded. Saving your claim...", true);
  const final = await sessionRequest("FINALIZE_CLAIM", attempt, user, {fields:attempt.fields});
  finishMemberClaim(final, attempt, user);
}

async function runMemberSubmission(payload) {
  const user = currentUser;
  if (!user || !membershipVerified || auth.currentUser?.uid !== user.uid) return;

  if (!memberAttempt) {
    try {
      memberAttempt = makeMemberAttempt(payload, user);
      freezeMemberForm();
    } catch (error) {
      showResult(error.message || "Check your document selection.", false);
      return;
    }
  }

  const attempt = memberAttempt;
  submitting = true;
  button.disabled = true;
  restartButton.hidden = true;

  try {
    if (attempt.phase === "FINALIZE_PENDING") {
      const status = verifyUploadView(await sessionRequest("GET_UPLOAD_SESSION", attempt, user), attempt);
      if (status.sessionStatus === "FINALIZING") {
        showResult("Your claim is still being processed. Please check its status again shortly. Do not create a second claim.", false);
        button.textContent = "CHECK REGISTRATION STATUS";
        return;
      }
      if (status.sessionStatus === "MANUAL REVIEW") {
        submissionLocked = true;
        button.textContent = "CONTACT SUPPORT";
        showResult("Your claim requires manual review. Contact support before starting another claim." +
          (status.leadId ? "\nReference: " + status.leadId : ""), false);
        return;
      }
      if (!["OPEN", "COMPLETED"].includes(status.sessionStatus)) {
        submissionLocked = true;
        button.textContent = "CONTACT SUPPORT";
        showResult("Upload session closed. Contact support before starting a new claim.", false);
        return;
      }
      await finalizeMemberAttempt(attempt, user);
      return;
    }

    button.textContent = "PREPARING UPLOAD...";
    const start = verifyUploadView(await sessionRequest("START_UPLOAD_SESSION", attempt, user, {service}), attempt);
    if (start.sessionStatus !== "OPEN") throw new Error("Upload session is not open.");

    const confirmed = new Set(start.documents
      .filter(d => d.status === "UPLOADED" || d.status === "COMMITTED")
      .map(d => d.documentId));

    for (let i = 0; i < attempt.documents.length; i++) {
      const doc = attempt.documents[i];
      if (confirmed.has(doc.documentId)) continue;
      button.textContent = "UPLOADING " + (i + 1) + " / " + attempt.documents.length;
      showResult("Uploading document " + (i + 1) + " of " + attempt.documents.length + "…", true);

      // Only one document's contents are encoded per request.
      const reply = verifyUploadView(await sessionRequest("UPLOAD_DOCUMENT", attempt, user, {
        category:doc.category,
        documentId:doc.documentId,
        file:{name:doc.file.name,mimeType:doc.mimeType,base64:await readBase64(doc.file)}
      }), attempt);
      if (reply.sessionStatus !== "OPEN" ||
          !reply.documents.some(d => d.documentId === doc.documentId &&
            d.category === doc.category && d.status === "UPLOADED")) {
        throw new Error("Document upload could not be confirmed.");
      }
      confirmed.add(doc.documentId);
    }

    await finalizeMemberAttempt(attempt, user);

  } catch (error) {
    if (attempt.phase === "FINALIZE_PENDING") {
      button.textContent = "CHECK REGISTRATION STATUS";
      showResult("Registration could not be confirmed. Keep this page open and use Check Registration Status. Do not submit another claim.", false);
    } else {
      button.textContent = "RETRY DOCUMENT UPLOAD";
      restartButton.hidden = false;
      showResult("Document upload could not be confirmed. Retry to continue the same session, or cancel the session to select files again.", false);
    }
  } finally {
    submitting = false;
    button.disabled = submissionLocked || !membershipVerified ||
      auth.currentUser?.uid !== user.uid;
    result.scrollIntoView({behavior:"smooth", block:"center"});
  }
}

async function cancelMemberAttempt() {
  const attempt = memberAttempt;
  const user = currentUser;
  if (!attempt || attempt.phase !== "UPLOAD" || submitting || !user ||
      !membershipVerified || user.uid !== attempt.userId) return;
  submitting = true;
  button.disabled = true;
  restartButton.disabled = true;
  try {
    // Start is idempotent; it also resolves an uncertain initial response.
    const status = verifyUploadView(await sessionRequest("START_UPLOAD_SESSION", attempt, user, {service}), attempt);
    if (status.sessionStatus === "OPEN") {
      const response = await sessionRequest("CANCEL_UPLOAD_SESSION", attempt, user);
      if (response?.success !== true || response.sessionId !== attempt.sessionId ||
          response.sessionStatus !== "CANCELLED") throw new Error("Cancellation unconfirmed.");
    } else if (!["CANCELLED", "EXPIRED"].includes(status.sessionStatus)) {
      throw new Error("Session requires review.");
    }
    // Cancellation changes session status only; temporary files are retained.
    memberAttempt = null;
    unfreezeMemberForm();
    documentInputs.forEach(({input}) => { input.value = ""; });
    restartButton.hidden = true;
    button.textContent = "REGISTER NEW CLAIM";
    showResult("Session closed. Select your fictional documents again.", true);
  } catch (error) {
    showResult("Session cancellation could not be confirmed. Retry or contact support.", false);
  } finally {
    submitting = false;
    restartButton.disabled = false;
    button.disabled = submissionLocked || !membershipVerified || auth.currentUser?.uid !== user.uid;
  }
}

// CUSTOMER AUTHENTICATION

onAuthStateChanged(auth, async (user) => {

  currentUser = user;
  membershipVerified = false;
  documentInputs.forEach(({input}) => { input.disabled = true; });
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

    enableMemberDocuments();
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

  if (memberMode && memberAttempt) {
    await runMemberSubmission(null);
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

  if (memberMode) {
    await runMemberSubmission(payload);
    return;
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




