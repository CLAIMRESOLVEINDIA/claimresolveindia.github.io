
// CLAIM RESOLVE - FIREBASE CONFIGURATION
// Operated by OVISTAA ASSOCIATES

import { initializeApp } from
"https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";

import { getAuth } from
"https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyD38pwfPBwwH4AI_6ZTNX2t7zh8nPsGwLk",
  authDomain: "claim-resolve.firebaseapp.com",
  projectId: "claim-resolve",
  storageBucket: "claim-resolve.firebasestorage.app",
  messagingSenderId: "757399024914",
  appId: "1:757399024914:web:5a377d6cdf5042ee78efcb"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

export { app, auth };
