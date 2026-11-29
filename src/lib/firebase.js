// src/lib/firebase.js
// Inisialisasi Firebase Auth & Firestore untuk EcoBox.

import { initializeApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json" with { type: "json" };

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export const OperationType = Object.freeze({
  CREATE: "create",
  UPDATE: "update",
  DELETE: "delete",
  LIST: "list",
  GET: "get",
  WRITE: "write",
});

/**
 * Bungkus error Firestore menjadi JSON terstruktur sesuai kontrak diagnostik.
 * @param {unknown} error
 * @param {string} operationType
 * @param {string | null} path
 */
export function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

/** Validasi koneksi Firestore saat aplikasi pertama kali dimuat. */
export async function testConnection() {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration.");
    }
  }
}

function sanitizeString(value, fallback, maxLength) {
  const str = typeof value === "string" ? value.trim() : "";
  const safe = str || fallback;
  return safe.slice(0, maxLength);
}

function isValidDocId(id) {
  return typeof id === "string" && id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

export function onAuthChange(callback) {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle() {
  const result = await signInWithPopup(auth, googleProvider);
  if (result.user) {
    await upsertUserProfile(result.user);
  }
  return result.user;
}

export async function signOutUser() {
  await signOut(auth);
}

/** Sinkronkan profil pemain ke `/users/{uid}` dengan validasi sesuai blueprint. */
export async function upsertUserProfile(user = auth.currentUser) {
  if (!user || !isValidDocId(user.uid) || !user.email) return null;

  const path = `users/${user.uid}`;
  const ref = doc(db, "users", user.uid);
  const displayName = sanitizeString(user.displayName, "Pemain EcoBox", 100);
  const email = sanitizeString(user.email, "", 254);
  if (email.length < 3) return null;

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        displayName,
        email,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return { uid: user.uid, displayName, email };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/** Simpan metadata dunia ke `/worlds/{worldId}`. */
export async function saveWorldMetadata(worldId, payload) {
  const user = auth.currentUser;
  if (!user) throw new Error("Pengguna belum masuk.");
  if (!isValidDocId(worldId)) throw new Error("ID dunia tidak valid.");

  const path = `worlds/${worldId}`;
  const ref = doc(db, "worlds", worldId);
  const cityName = sanitizeString(payload?.cityName, "Lembah Hijau", 80);
  const seed = Math.max(0, Math.min(4294967295, Math.trunc(Number(payload?.seed) || 0)));
  const day = Math.max(1, Math.min(10000000, Math.trunc(Number(payload?.day) || 1)));
  const hours = Math.max(0, Math.min(24, Number(payload?.hours) || 0));

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        cityName,
        seed,
        day,
        hours,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: user.uid,
        cityName,
        seed,
        day,
        hours,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/** Ambil daftar simpanan dunia milik pengguna yang sedang masuk. */
export async function listUserWorlds() {
  const user = auth.currentUser;
  if (!user) return [];

  const path = "worlds";
  try {
    const q = query(collection(db, "worlds"), where("ownerId", "==", user.uid));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/** Hapus simpanan dunia milik pengguna. */
export async function deleteWorldMetadata(worldId) {
  if (!isValidDocId(worldId)) throw new Error("ID dunia tidak valid.");
  const path = `worlds/${worldId}`;
  try {
    await deleteDoc(doc(db, "worlds", worldId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
