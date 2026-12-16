

import { auth } from "./firebase-config.js";

import {
onAuthStateChanged, signInWithEmailAndPassword, signOut,
setPersistence, browserSessionPersistence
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
let firstPaymentAttempt = null;
let paymentContinue = null;
let paymentCancel = null;
let paymentStatus = null;
let paymentTransaction = null;
let paymentScreenshot = null;
let demoLoginPanel = null;
let demoLoginEmail = null;
let demoLoginPassword = null;
let demoLoginButton = null;
let demoLoginStatus = null;
let gatedElements = [];
let gatedControls = [];

function registrationReady() {
return memberMode ? membershipVerified :
Boolean(firstPaymentAttempt?.confirmed && currentUser &&
firstPaymentAttempt.userId === currentUser.uid);
}

function setPaymentGate(ready) {
gatedElements.forEach(el => { el.hidden = !ready; });
if (ready) {
gatedControls.forEach(({el, disabled}) => { el.disabled = disabled; });
gatedControls = [];
enableMemberDocuments();
} else if (!gatedControls.length) {
gatedControls = gatedElements.flatMap(el =>
Array.from(el.querySelectorAll("input, textarea, select")))
.map(el => ({el, disabled:el.disabled}));
gatedControls.forEach(({el}) => { el.disabled = true; });
}
if (memberPayment) memberPayment.hidden = true;
button.hidden = !ready;
button.disabled = !ready || submitting || submissionLocked;
}

function showPaymentStatus(message, ok) {
paymentStatus.textContent = message;
paymentStatus.style.color = ok ? "#00865f" : "#92400e";
}

// First-time TEST sign-in stays inside this page; never navigates away.
function setDemoLoginVisible(visible) {
if (!demoLoginPanel) return;
demoLoginPanel.hidden = !visible;
demoLoginEmail.disabled = !visible;
demoLoginPassword.disabled = !visible;
demoLoginButton.disabled = !visible;
if (!visible) {
demoLoginEmail.value = "";
demoLoginPassword.value = "";
demoLoginStatus.textContent = "";
}
}

function setupDemoLogin() {
demoLoginPanel = document.createElement("div");
demoLoginPanel.style.cssText = "margin:18px 0;padding:18px;background:#eef6f7;border:1px solid #c4dbdf;border-radius:9px";
const title = document.createElement("h3");
title.textContent = "Demo account sign-in";
const note = document.createElement("p");
note.textContent = "Sign in here with your authorised demo account. You will stay on this form.";
const emailLabel = document.createElement("label");
emailLabel.htmlFor = "demoLoginEmail";
emailLabel.textContent = "Demo account email";
demoLoginEmail = document.createElement("input");
demoLoginEmail.id = "demoLoginEmail";
demoLoginEmail.type = "email";
demoLoginEmail.autocomplete = "username";
const passwordLabel = document.createElement("label");
passwordLabel.htmlFor = "demoLoginPassword";
passwordLabel.textContent = "Password";
demoLoginPassword = document.createElement("input");
demoLoginPassword.id = "demoLoginPassword";
demoLoginPassword.type = "password";
demoLoginPassword.autocomplete = "current-password";
demoLoginButton = document.createElement("button");
demoLoginButton.type = "button";
demoLoginButton.textContent = "SIGN IN ON THIS PAGE";
demoLoginButton.style.marginTop = "12px";
demoLoginStatus = document.createElement("p");
demoLoginStatus.setAttribute("role", "status");
demoLoginStatus.setAttribute("aria-live", "polite");
demoLoginPanel.append(title, note, emailLabel, demoLoginEmail,
passwordLabel, demoLoginPassword, demoLoginButton, demoLoginStatus);
paymentContinue.before(demoLoginPanel);
demoLoginButton.addEventListener("click", signInOnRegistrationPage);
[demoLoginEmail, demoLoginPassword].forEach(el => {
el.addEventListener("keydown", event => {
if (event.key === "Enter") {
event.preventDefault();
demoLoginButton.click();
}
});
});
setDemoLoginVisible(!currentUser);
}

async function signInOnRegistrationPage() {
if (memberMode || demoLoginButton.disabled || currentUser) return;
const email = demoLoginEmail.value.trim().toLowerCase();
const password = demoLoginPassword.value;
if (!email || !password) {
demoLoginStatus.textContent = "Enter your demo account email and password.";
return;
}
demoLoginButton.disabled = true;
demoLoginEmail.disabled = true;
demoLoginPassword.disabled = true;
demoLoginStatus.textContent = "Signing in...";
try {
await setPersistence(auth, browserSessionPersistence);
const credentials = await signInWithEmailAndPassword(auth, email, password);
if (!/^CR-U-\d{6,}$/.test(credentials.user.uid)) {
await signOut(auth);
throw new Error("DEMO_ACCOUNT_REQUIRED");
}
demoLoginPassword.value = "";
setDemoLoginVisible(false);
showResult("Signed in. Enter the demo transaction ID and select your fictional proof.", true);
} catch (error) {
setDemoLoginVisible(true);
demoLoginPassword.value = "";
demoLoginStatus.textContent = error.code === "auth/network-request-failed"
? "Network error. Check your internet connection and retry."
: error.code === "auth/too-many-requests"
? "Too many sign-in attempts. Please try later."
: "Sign-in failed. Check your authorised demo account credentials.";
demoLoginPassword.focus();
} finally {
if (!demoLoginPanel.hidden) {
demoLoginButton.disabled = false;
demoLoginEmail.disabled = false;
demoLoginPassword.disabled = false;
}
}
}

function setupFirstPayment() {
if (!registrationPayment) throw new Error("Registration payment section missing.");
// No payable QR, UPI link or real transaction request in TEST mode.
const qr = registrationPayment.querySelector("img");
if (qr) qr.parentElement.remove();
registrationPayment.querySelector("h2").textContent = "Registration Payment — TEST ONLY";
form.prepend(registrationPayment);
registrationPayment.hidden = false;

paymentTransaction = registrationPayment.querySelector("input:not([type=file])");
paymentScreenshot = registrationPayment.querySelector('input[type="file"]');
if (!paymentTransaction || !paymentScreenshot) throw new Error("Payment inputs missing.");
paymentTransaction.id = "transactionId";
paymentTransaction.name = "transactionId";
paymentTransaction.placeholder = "DEMO-TEST123";
paymentTransaction.maxLength = 55;
paymentTransaction.autocomplete = "off";
paymentScreenshot.id = "paymentScreenshot";
paymentScreenshot.name = "paymentScreenshot";
paymentScreenshot.accept = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";
paymentScreenshot.multiple = false;
paymentTransaction.disabled = false;
paymentScreenshot.disabled = false;

const instruction = document.createElement("p");
instruction.textContent = "TEST MODE: ₹99 is simulated. Do not pay. Enter a unique DEMO- transaction ID and select one fictional receipt or screenshot (PDF, JPG or PNG, maximum 10 MB).";
paymentTransaction.before(instruction);

paymentContinue = document.createElement("button");
paymentContinue.type = "button";
paymentContinue.textContent = "UPLOAD DEMO PAYMENT PROOF & CONTINUE";
paymentContinue.disabled = false;
paymentContinue.addEventListener("click", continueAfterPayment);

paymentCancel = document.createElement("button");
paymentCancel.type = "button";
paymentCancel.textContent = "CANCEL DEMO PAYMENT SESSION";
paymentCancel.hidden = true;
paymentCancel.style.marginTop = "12px";
paymentCancel.addEventListener("click", cancelFirstPayment);

paymentStatus = document.createElement("p");
paymentStatus.setAttribute("role", "status");
paymentStatus.setAttribute("aria-live", "polite");
registrationPayment.append(paymentContinue, paymentCancel, paymentStatus);
setupDemoLogin();

gatedElements = Array.from(form.children).filter(el =>
![registrationPayment, memberPayment, result, button].includes(el));
if (memberPayment) memberPayment.hidden = true;
setPaymentGate(false);
}

function resetFirstPayment(message) {
firstPaymentAttempt = null;
paymentTransaction.value = "";
paymentScreenshot.value = "";
paymentTransaction.disabled = false;
paymentScreenshot.disabled = false;
paymentContinue.hidden = false;
paymentContinue.disabled = false;
paymentContinue.textContent = "UPLOAD DEMO PAYMENT PROOF & CONTINUE";
paymentCancel.hidden = true;
paymentCancel.disabled = false;
setPaymentGate(false);
showPaymentStatus(message, true);
}

async function continueAfterPayment() {
if (memberMode || submitting || submissionLocked) return;
if (!currentUser) {
setDemoLoginVisible(true);
showPaymentStatus("Sign in using the demo account on this page before uploading. Your selected file will stay here.", false);
demoLoginEmail.focus();
return;
}
const user = currentUser;
if (!firstPaymentAttempt) {
try {
const txn = paymentTransaction.value.trim().toUpperCase();
if (!/^DEMO-[A-Z0-9-]{3,50}$/.test(txn)) {
throw new Error("Enter a unique demo transaction ID, for example DEMO-TEST123.");
}
const file = paymentScreenshot.files?.[0];
if (!file || !file.size || file.size > MAX_FILE_BYTES) {
throw new Error("Select one fictional payment proof, maximum 10 MB.");
}
firstPaymentAttempt = {userId:user.uid, sessionId:crypto.randomUUID(),
transactionId:txn, documentId:crypto.randomUUID(), file, mimeType:uploadMimeType(file), confirmed:false};
paymentTransaction.value = txn;
paymentTransaction.disabled = true;
paymentScreenshot.disabled = true;
} catch (error) {
showPaymentStatus(error.message, false);
return;
}
}
const attempt = firstPaymentAttempt;
if (attempt.userId !== user.uid) return;
submitting = true;
paymentContinue.disabled = true;
paymentCancel.disabled = true;
try {
showPaymentStatus("Uploading demo payment proof...", true);
const start = verifyUploadView(await sessionRequest("START_UPLOAD_SESSION",attempt,user,{service}),attempt);
if (start.sessionStatus !== "OPEN") throw new Error("Session unavailable.");
if (!start.documents.some(d => d.documentId === attempt.documentId &&
d.category === "paymentScreenshot" && d.status === "UPLOADED")) {
const reply = verifyUploadView(await sessionRequest("UPLOAD_DOCUMENT",attempt,user,{
category:"paymentScreenshot",documentId:attempt.documentId,
file:{name:attempt.file.name,mimeType:attempt.mimeType,base64:await readBase64(attempt.file)}
}),attempt);
if (reply.sessionStatus !== "OPEN" || !reply.documents.some(d =>
d.documentId === attempt.documentId && d.category === "paymentScreenshot" && d.status === "UPLOADED")) {
throw new Error("Payment proof not confirmed.");
}
}
attempt.confirmed = true;
paymentContinue.hidden = true;
paymentCancel.hidden = false;
showPaymentStatus("Demo proof uploaded. Complete the registration form below. Payment has NOT been verified.", true);
submitting = false;
setPaymentGate(true);
button.textContent = "SUBMIT DEMO REGISTRATION";
showResult("TEST MODE — complete the form using fictional information only.",true);
} catch (error) {
paymentContinue.textContent = "RETRY DEMO PAYMENT UPLOAD";
paymentCancel.hidden = false;
showPaymentStatus("Could not confirm the upload. Retry the same session or cancel.",false);
} finally {
submitting = false;
paymentContinue.disabled = !currentUser || auth.currentUser?.uid !== user.uid;
paymentCancel.disabled = !currentUser || auth.currentUser?.uid !== user.uid;
}
}

async function cancelFirstPayment() {
const attempt = firstPaymentAttempt;
const user = currentUser;
if (!attempt || !user || submitting || submissionLocked || memberAttempt ||
attempt.userId !== user.uid) return;
submitting = true;
button.disabled = true;
paymentContinue.disabled = true;
paymentCancel.disabled = true;
try {
const status = verifyUploadView(await sessionRequest("START_UPLOAD_SESSION",attempt,user,{service}),attempt);
if (status.sessionStatus === "OPEN") {
const reply = await sessionRequest("CANCEL_UPLOAD_SESSION",attempt,user);
if (reply?.success !== true || reply.sessionId !== attempt.sessionId ||
reply.sessionStatus !== "CANCELLED") throw new Error("Cancellation unavailable.");
} else if (!["CANCELLED","EXPIRED"].includes(status.sessionStatus)) {
throw new Error("Session requires review.");
}
documentInputs.forEach(({input}) => { input.value = ""; });
resetFirstPayment("Demo session cancelled. Temporary documents are retained.");
} catch (error) {
showPaymentStatus("Cancellation could not be confirmed. Retry or contact support.",false);
} finally {
submitting = false;
paymentCancel.disabled = false;
paymentContinue.disabled = !currentUser;
button.disabled = !registrationReady() || submissionLocked;
}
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
let totalBytes = memberMode ? 0 : firstPaymentAttempt.file.size;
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
if (docs.length + (memberMode ? 0 : 1) > 50 || totalBytes > MAX_SESSION_BYTES) {
throw new Error("Maximum 50 files and 200 MB per claim.");
}

const {action, service: ignoredService, ...fields} = payload;
return {
userId: user.uid,
sessionId: memberMode ? crypto.randomUUID() : firstPaymentAttempt.sessionId,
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
const response = await sendRequest({action, sessionId:attempt.sessionId, ...extra,
...(memberMode ? {} : {registrationType:"FIRST_TIME"})}, user);
if (auth.currentUser?.uid !== user.uid) throw new Error("Customer session changed.");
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
paymentCancel.hidden = true;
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
if (!user || !registrationReady() || auth.currentUser?.uid !== user.uid) return;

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
if (!memberMode) paymentCancel.hidden = true;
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
button.disabled = submissionLocked || !registrationReady() ||
auth.currentUser?.uid !== user.uid;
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
resetFirstPayment("Session closed. Start again with a new demo payment proof.");
showResult("Session cancelled. Temporary documents are retained.",true);
} else {
button.textContent = "REGISTER NEW CLAIM";
showResult("Session closed. Select your fictional documents again.", true);
}
} catch (error) {
showResult("Session cancellation could not be confirmed. Retry or contact support.", false);
} finally {
submitting = false;
restartButton.disabled = false;
button.disabled = submissionLocked || !registrationReady() || auth.currentUser?.uid !== user.uid;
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
"You can enter demo payment details now. Sign in on this page before uploading.",
false
);
setDemoLoginVisible(true);
paymentContinue.disabled = false;
paymentTransaction.disabled = Boolean(firstPaymentAttempt);
paymentScreenshot.disabled = Boolean(firstPaymentAttempt);
if (firstPaymentAttempt?.confirmed) {
setPaymentGate(false);
}
return;

}

// First-time DEMO runs only under the authenticated test identity.
if (!memberMode) {
setDemoLoginVisible(false);
const email = document.getElementById("emailAddress");
email.value = user.email || "";
email.readOnly = true;
const emailNote = email.parentElement.querySelector("p");
if (emailNote) emailNote.textContent = "Signed-in demo account only. No new account is activated during this test.";
if (firstPaymentAttempt && firstPaymentAttempt.userId !== user.uid) {
// Never carry another user's upload session into a new account.
submissionLocked = true;
showResult("Sign-in changed. Reopen the demo form before continuing.",false);
return;
}
if (!firstPaymentAttempt && !submissionLocked) {
paymentTransaction.disabled = false;
paymentScreenshot.disabled = false;
paymentContinue.disabled = false;
} else if (firstPaymentAttempt?.confirmed && !submissionLocked) {
setPaymentGate(true);
}
showResult("Signed in for testing. Upload fictional payment proof first.",true);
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

if (!registrationReady()) {

showResult(
memberMode ? "Active membership verification required." : "Upload demo payment proof first.",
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

if (!memberMode) payload.transactionId = firstPaymentAttempt.transactionId;
await runMemberSubmission(payload);
});

