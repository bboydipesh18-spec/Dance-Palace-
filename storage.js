// Thin adapter that mimics the artifact's window.storage.get/set API,
// backed by Firebase Firestore instead.
//
// Two storage patterns are used:
// 1. Single-document store (batches, settings) — small, no photos,
//    safe to keep as one JSON blob per key.
// 2. Collection store (students, workshops) — each record gets its
//    own Firestore document, because records include base64 photos
//    and Firestore has a hard 1MB-per-document limit. Cramming every
//    student into one shared document silently breaks once combined
//    photo data crosses that limit.
import { db } from "./firebase";
import { doc, getDoc, setDoc, collection, getDocs, deleteDoc } from "firebase/firestore";

const COLLECTION = "dance-palace-data";

export const storage = {
  async get(key) {
    const snap = await getDoc(doc(db, COLLECTION, key));
    if (!snap.exists()) return null;
    return { key, value: snap.data().value };
  },
  async set(key, value) {
    await setDoc(doc(db, COLLECTION, key), { value, updatedAt: new Date().toISOString() });
    return { key, value };
  },
};

export const docStore = {
  async getAll(collectionName) {
    const snap = await getDocs(collection(db, collectionName));
    return snap.docs.map((d) => d.data());
  },
  async setOne(collectionName, id, data) {
    await setDoc(doc(db, collectionName, id), data);
  },
  async deleteOne(collectionName, id) {
    await deleteDoc(doc(db, collectionName, id));
  },
  // Replaces the entire collection with a new set of records (used for
  // restoring a full backup). Deletes anything not present in `items`.
  async replaceAll(collectionName, items) {
    const existing = await getDocs(collection(db, collectionName));
    const keepIds = new Set(items.map((i) => i.id));
    await Promise.all(
      existing.docs.map((d) => (keepIds.has(d.id) ? Promise.resolve() : deleteDoc(doc(db, collectionName, d.id))))
    );
    await Promise.all(items.map((item) => setDoc(doc(db, collectionName, item.id), item)));
  },
};
