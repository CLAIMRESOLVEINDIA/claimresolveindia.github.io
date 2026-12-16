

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

const credentials = user ? (memberMode ? {idToken: await user.getIdToken()} :
  {email: user.email, registrationToken: user.registrationToken}) : {};

const response = await fetch(GATEWAY_URL, {

method: "POST",

headers: {
"Content-Type": "text/plain;charset=UTF-8"
},

credentials: "omit",
redirect: "follow",

body: JSON.stringify({
...payload,
...credentials
})

});

if (!response.ok) {
throw new Error("Connection failed.");
}

return await response.json();

}

/* STEP 72 — authenticated TEST member and first-time registration */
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
let paymentTransaction = null;
let paymentScreenshot = null;
let otpSessionId = crypto.randomUUID();
let otpPanel, otpInput, otpSend, otpVerify, otpStatus, otpEmail;
let otpBusy = false;

function sameUser(user) {
  return !!user && (memberMode ? auth.currentUser?.uid === user.uid :
    currentUser?.uid === user.uid && currentUser.email === user.email &&
    currentUser.expiresAt > Date.now());
}

function registrationReady() {
  return memberMode ? membershipVerified : sameUser(currentUser);
}

function setupEmailOtp() {
  otpEmail = document.getElementById("emailAddress");
  if (!otpEmail) throw new Error("Registration email missing.");
  otpEmail.disabled = false;
  otpEmail.readOnly = false;
  otpEmail.required = true;
  otpEmail.type = "email";
  const note = otpEmail.parentElement.querySelector("p");
  if (note) note.textContent = "Enter your authorised TEST email. Complete the CAPTCHA and email verification at the bottom of this form.";

  otpPanel = document.createElement("div");
  otpPanel.style.cssText = "margin:12px 0;padding:16px;background:#eef6f7;border:1px solid #c4dbdf;border-radius:9px";
  otpSend = document.createElement("button");
  otpSend.type = "button";
  otpSend.textContent = "SEND EMAIL OTP";
  const label = document.createElement("label");
  label.htmlFor = "registrationOtp";
  label.textContent = "Six-digit verification code";
  otpInput = document.createElement("input");
  otpInput.id = "registrationOtp";
  otpInput.type = "text";
  otpInput.inputMode = "numeric";
  otpInput.autocomplete = "one-time-code";
  otpInput.maxLength = 6;
  otpInput.dataset.otpControl = "true";
  otpVerify = document.createElement("button");
  otpVerify.type = "button";
  otpVerify.textContent = "VERIFY EMAIL";
  otpStatus = document.createElement("p");
  otpStatus.setAttribute("role", "status");
  otpStatus.setAttribute("aria-live", "polite");
  otpPanel.append(otpSend, label, otpInput, otpVerify, otpStatus);
  const captcha = form.querySelector(".g-recaptcha");
  if (!captcha || !captcha.parentElement) throw new Error("CAPTCHA widget missing.");
  captcha.parentElement.insertAdjacentElement("afterend", otpPanel);
  otpSend.addEventListener("click", () => requestOtp(false));
  otpVerify.addEventListener("click", () => requestOtp(true));
  otpEmail.addEventListener("input", () => {
    if (memberAttempt) return;
    currentUser = null;
    otpInput.value = "";
    otpStatus.textContent = "Verify the new email address.";
    button.disabled = true;
  });
  otpInput.addEventListener("keydown", e => {
    if (e.key === "Enter") { e.preventDefault(); otpVerify.click(); }
  });
}

async function requestOtp(verify) {
  if (otpBusy || submitting || submissionLocked) return;
  const email = otpEmail.value.trim().toLowerCase();
  if (!email || !otpEmail.checkValidity()) {
    otpStatus.textContent = "Enter a valid email address."; return;
  }
  if (verify && !/^\d{6}$/.test(otpInput.value.trim())) {
    otpStatus.textContent = "Enter the six-digit code."; return;
  }
  let captchaToken = "";
  if (!verify) {
    try {
      captchaToken = window.grecaptcha?.getResponse() || "";
    } catch (ignored) {}
    if (!captchaToken) {
      otpStatus.textContent = "Complete the CAPTCHA checkbox above, then click SEND EMAIL OTP.";
      return;
    }
  }
  otpBusy = true;
  otpSend.disabled = otpVerify.disabled = true;
  const oldReadOnly = otpEmail.readOnly;
  otpEmail.readOnly = true;
  button.disabled = true;
  try {
    if (!verify) currentUser = null;
    const payload = {action:verify ? "VERIFY_REGISTRATION_OTP" : "SEND_REGISTRATION_OTP",
      email, sessionId:otpSessionId};
    if (verify) payload.otp = otpInput.value.trim();
    else payload.captchaToken = captchaToken;
    const data = await sendRequest(payload, null);
    if (data?.success !== true || data.mode !== "TEST" || data.sessionId !== otpSessionId)
      throw new Error(data?.message || "Email verification could not be confirmed.");
    if (verify) {
      if (!data.emailVerified || typeof data.registrationToken !== "string" ||
          !Number.isFinite(Number(data.expiresIn)) || Number(data.expiresIn) <= 0) {
        throw new Error("Verification credential missing.");
      }
      currentUser = {uid:otpSessionId, email, registrationToken:data.registrationToken,
        expiresAt:Date.now()+Number(data.expiresIn)*1000};
      otpInput.value = "";
      otpStatus.textContent = "Email verified. Complete the form and submit.";
      showResult("Email verified for this fictional registration.", true);
    } else {
      otpStatus.textContent = "Code sent. Check your email inbox or spam folder.";
    }
  } catch (error) {
    otpStatus.textContent = error.message || "Email verification unavailable. Try again.";
  } finally {
    if (!verify) {
      try { window.grecaptcha?.reset(); } catch (ignored) {}
    }
    otpBusy = false;
    otpSend.disabled = otpVerify.disabled = false;
    otpEmail.readOnly = !!memberAttempt || registrationReady() || oldReadOnly;
    button.disabled = submissionLocked || !registrationReady();
  }
}

// Keep the payment section in its original position AFTER patient details and documents.
function setupFirstPayment() {
  if (!registrationPayment) throw new Error("Registration payment section missing.");
  // Payment artwork is only a preview until real UPI payment is configured.
  const demoHeading = Array.from(registrationPayment.querySelectorAll("h2"))
    .find(el => el.textContent.includes("DEMO PAYMENT"));
  if (demoHeading) {
    const preview = document.createElement("div");
    preview.style.cssText = "position:relative;display:block;width:200px;height:200px;margin:14px auto;background:#fff;border:1px solid #ccd6dc;border-radius:12px;overflow:hidden;";
    const qr = document.createElement("img");
    qr.src = "./download.png";
    qr.alt = "Blurred QR preview — not for payment";
    qr.style.cssText = "width:100%;height:100%;object-fit:contain;filter:blur(11px);pointer-events:none;user-select:none;";
    const label = document.createElement("div");
    label.style.cssText = "position:absolute;inset:0;display:grid;place-items:center;color:#fff;background:rgba(6,45,69,.68);font-weight:bold;padding:10px;text-align:center;";
    label.textContent = "DEMO QR — DO NOT PAY";
    preview.append(qr, label);
    demoHeading.insertAdjacentElement("afterend", preview);
  }
  registrationPayment.querySelector("h2").textContent = "Registration Payment — TEST ONLY";
  registrationPayment.hidden = false;
  if (memberPayment) memberPayment.hidden = true;

  paymentTransaction = registrationPayment.querySelector("input:not([type=file])");
  paymentScreenshot = registrationPayment.querySelector('input[type="file"]');
  if (!paymentTransaction || !paymentScreenshot) throw new Error("Payment inputs missing.");
  paymentTransaction.id = "transactionId";
  paymentTransaction.name = "transactionId";
  paymentTransaction.placeholder = "DEMO-TEST123";
  paymentTransaction.maxLength = 50;
  paymentTransaction.autocomplete = "off";
  paymentTransaction.required = true;
  paymentTransaction.disabled = false;
  paymentScreenshot.id = "paymentScreenshot";
  paymentScreenshot.name = "paymentScreenshot";
  paymentScreenshot.accept = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";
  paymentScreenshot.multiple = false;
  paymentScreenshot.required = true;
  paymentScreenshot.disabled = false;

  const instruction = document.createElement("p");
  instruction.textContent = "TEST MODE: ₹99 is simulated. Do not pay. Enter a unique DEMO- transaction ID and select one fictional payment proof (PDF, JPG or PNG, maximum 10 MB).";
  paymentTransaction.before(instruction);

  setupEmailOtp();
  enableMemberDocuments();
  button.hidden = false;
  button.textContent = "SUBMIT DEMO REGISTRATION";
  button.disabled = true;
}

if (!memberMode) setupFirstPayment();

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
  let txn = "";
  // Only the upload order is payment first, to satisfy the existing backend.
  // The visible form stays in patient-details-first order.
  if (!memberMode) {
    txn = paymentTransaction.value.trim().toUpperCase();
    if (!/^DEMO-[A-Z0-9-]{3,45}$/.test(txn)) {
      throw new Error("Enter a unique demo transaction ID, for example DEMO-TEST123.");
    }
    const file = paymentScreenshot.files?.[0];
    if (!file || !file.size || file.size > MAX_FILE_BYTES) {
      throw new Error("Select one fictional payment proof, maximum 10 MB.");
    }
    docs.push({category:"paymentScreenshot", file, mimeType:uploadMimeType(file), documentId:crypto.randomUUID()});
    totalBytes += file.size;
  }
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
    throw new Error("Maximum 50 files and 200 MB per registration, including payment proof.");
  }

  const {action, service: ignoredService, ...fields} = payload;
  if (!memberMode) fields.transactionId = txn;
  return {
    userId: user.uid,
    sessionId: memberMode ? crypto.randomUUID() : otpSessionId,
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
lockedControls = Array.from(form.querySelectorAll("input, textarea, select")).filter(el => !el.dataset.otpControl)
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
if (!sameUser(user) || attempt.userId !== user.uid) {
throw new Error("Customer session changed.");
}
const response = await sendRequest({action, sessionId:attempt.sessionId, ...extra,
...(memberMode ? {} : {registrationType:"FIRST_TIME"})}, memberMode ? user : currentUser);
if (!sameUser(user)) throw new Error("Customer session changed.");
return response;
}

function finishMemberClaim(data, attempt, user) {
if (!memberMode) {
if (data?.success !== true || data.mode !== "TEST" ||
data.sessionStatus !== "COMPLETED" || data.sessionId !== attempt.sessionId ||
data.service !== service || !data.leadId || data.customerId !== "" ||
Number(data.registrationFee) !== 99 || data.paymentStatus !== "PENDING VERIFICATION") {
throw new Error("Demo registration result could not be confirmed.");
}
submissionLocked = true;
memberAttempt = null;
restartButton.hidden = true;
button.textContent = "REGISTRATION COMPLETED";
showResult("DEMO REGISTRATION RECEIVED!\n\nLead ID: " + data.leadId +
"\nRegistration Charge: ₹99 (simulated)\nPayment Status: PENDING VERIFICATION" +
"\n\nNo real payment was made. No new customer account was activated.",true);
return;
}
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
if (!user || !registrationReady() || !sameUser(user)) {
  showResult("Email verification expired. Verify again to continue the same session.", false);
  return;
}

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
showResult(doc.category === "paymentScreenshot"
  ? "Uploading demo payment proof…"
  : "Uploading document " + (i + 1) + " of " + attempt.documents.length + "…", true);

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
button.disabled = submissionLocked || !registrationReady();
result.scrollIntoView({behavior:"smooth", block:"center"});
}
}

async function cancelMemberAttempt() {
const attempt = memberAttempt;
const user = currentUser;
if (!attempt || attempt.phase !== "UPLOAD" || submitting || !user ||
!registrationReady() || user.uid !== attempt.userId) return;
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
if (!memberMode) {
paymentTransaction.value = "";
paymentScreenshot.value = "";
paymentTransaction.disabled = false;
paymentScreenshot.disabled = false;
currentUser = null;
otpSessionId = crypto.randomUUID();
otpEmail.readOnly = false;
otpEmail.disabled = false;
otpInput.value = "";
otpStatus.textContent = "Verify email again for the new registration session.";
button.textContent = "SUBMIT DEMO REGISTRATION";
showResult("Session cancelled. Temporary documents are retained. Select new fictional files and proof.",true);
} else {
button.textContent = "REGISTER NEW CLAIM";
showResult("Session closed. Select your fictional documents again.", true);
}
} catch (error) {
showResult("Session cancellation could not be confirmed. Retry or contact support.", false);
} finally {
submitting = false;
restartButton.disabled = false;
button.disabled = submissionLocked || !registrationReady();
}
}

// CUSTOMER AUTHENTICATION

if (memberMode) onAuthStateChanged(auth, async (user) => {
currentUser = user;
membershipVerified = false;
documentInputs.forEach(({input}) => { input.disabled = true; });
button.disabled = true;
if (memberPayment) memberPayment.hidden = true;
if (!user) { location.replace("./customer-login.html"); return; }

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
!sameUser(user)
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
  if (memberMode) {
    location.href = "./customer-login.html";
  } else {
    showResult("Verify your email before submitting. Your entered details stay on this page.",false);
    otpEmail.focus();
  }
  return;
}

if (!registrationReady()) {

showResult(
memberMode ? "Active membership verification required." : "Verify your authorised demo email.",
false
);

return;

}

if (memberAttempt) {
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

{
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

await runMemberSubmission(payload);
});


