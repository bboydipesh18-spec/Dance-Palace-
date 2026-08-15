// Thin adapter that mimics the artifact's window.storage.get/set API,
// backed by Firebase Firestore instead. Each "key" (dp-students,
// dp-batches, dp-workshops, dp-settings) is stored as one document
// containing a JSON string, same shape the app already expects.
import { db } from "./firebase";
import { doc, getDoc, setDoc } from "firebase/firestore";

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
