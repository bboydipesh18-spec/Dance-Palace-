import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";

// 1. Go to https://console.firebase.google.com
// 2. Create a project (free "Spark" plan is enough for this app)
// 3. In the project, click the </> (Web) icon to register a web app
// 4. Firebase will show you a config object — paste those exact
//    values below, replacing every "REPLACE_ME" string.
// 5. In the left sidebar, go to Build -> Firestore Database -> Create database
//    (start in "test mode" for now, we'll lock it down with rules)
const firebaseConfig = {
  apiKey: "AIzaSyD10ghwllEB_hbcMAhGtEWhVB4B92J_p6s",
  authDomain: "dance-palace-admission.firebaseapp.com",
  projectId: "dance-palace-admission",
  storageBucket: "dance-palace-admission.firebasestorage.app",
  messagingSenderId: "786931081893",
  appId: "1:786931081893:web:ff42022d786436def8634c",
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
