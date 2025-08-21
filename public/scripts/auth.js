import { auth, db } from "./firebase-config.js";
import { 
  createUserWithEmailAndPassword, 
  updateProfile, 
  signInWithEmailAndPassword, 
  onAuthStateChanged, 
  signOut 
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, setDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Signup
export async function signUpUser(name, email, password) {
  const userCredential = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(userCredential.user, { displayName: name });
  await setDoc(doc(db, "users", userCredential.user.uid), {
    name,
    email,
    createdAt: new Date()
  });
  return userCredential.user;
}

// Login
export async function loginUser(email, password) {
  const userCredential = await signInWithEmailAndPassword(auth, email, password);
  return userCredential.user;
}

// Auth observer
export function authStateObserver(callback) {
  onAuthStateChanged(auth, callback);
}

// Logout
export async function logoutUser() {
  await signOut(auth);
}

/*

// ✅ Initialize Firebase only once
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

// ✅ Export Auth & Firestore

export const db = getFirestore(app);

// ✅ Auth state listener helper
export function authStateObserver(callback) {
  onAuthStateChanged(auth, callback);
}

// ✅ Sign out helper
export async function logoutUser() {
  await signOut(auth);
}


// Inside auth.js
import { createUserWithEmailAndPassword, updateProfile, signInWithEmailAndPassword } 
from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

// Signup function
export async function signUpUser(name, email, password) {
  const userCredential = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(userCredential.user, { displayName: name });
  return userCredential.user;
}

// Login function
export async function loginUser(email, password) {
  const userCredential = await signInWithEmailAndPassword(auth, email, password);
  return userCredential.user;
}


/*
import { GoogleAuthProvider, signInWithPopup } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, setDoc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { auth, db } from "./firebase-config.js";

// Google Sign-In
async function loginWithGoogle() {
  const provider = new GoogleAuthProvider();
  try {
    const result = await signInWithPopup(auth, provider);
    const user = result.user;

    const userRef = doc(db, "users", user.uid);
    const docSnap = await getDoc(userRef);

    if (!docSnap.exists()) {
      await setDoc(userRef, {
        name: user.displayName || "",
        email: user.email,
        createdAt: new Date(),
        provider: "google"
      });
    }

    window.location.href = "/dashboard.html";

  } catch (error) {
    console.error("Google sign-in failed", error);
    alert("Google sign-in failed: " + error.message);
  }
}

document.getElementById("googleLoginBtn").addEventListener("click", loginWithGoogle);
*/