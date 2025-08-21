import { initializeApp, getApps, getApp } 
from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";

import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCMZalB_DYi1fTYjcxqQkIeXBuODmBuL-Q",
  authDomain: "taskly-76ce8.firebaseapp.com",
  projectId: "taskly-76ce8",
  storageBucket: "taskly-76ce8.firebasestorage.app",
  messagingSenderId: "978844805314",
  appId: "1:978844805314:web:846605e9506a013f02f35b",
  measurementId: "G-LS1TPKMF3X"
};

const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
const auth = getAuth(app);
const db = getFirestore(app);

export { app, auth, db };

/*
let app;
if (!getApps().length) {
  app = initializeApp(firebaseConfig);
} else {
  app = getApps()[0];
}

const auth = getAuth(app);
const db = getFirestore(app);

export { app, auth, db }; */

