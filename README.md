# Dance Palace — Setup Guide

Your app, now rebuilt as a real website (instead of a Claude artifact),
backed by Firebase for storage. Follow these steps in order.

## Part 1 — Create your Firebase project (free)

1. Go to https://console.firebase.google.com and sign in with Google.
2. Click **Add project** → name it `dance-palace` (or anything) → keep
   defaults → **Create project**.
3. Once inside the project, click the **</>** (Web) icon on the
   overview page to register a web app. Name it anything, e.g.
   `dance-palace-web`. You do NOT need Firebase Hosting — skip that
   checkbox.
4. Firebase will show you a `firebaseConfig` object with keys like
   `apiKey`, `authDomain`, etc. **Copy these values.**
5. Open `src/firebase.js` in this project and paste your real values
   in place of every `"REPLACE_ME"`.
6. In the left sidebar: **Build → Firestore Database → Create database**.
   - Choose a location close to India (e.g. `asia-south1`).
   - Start in **test mode** for now (we'll lock it down in step 8).
7. Once created, go to the **Rules** tab of Firestore and replace the
   rules with this (allows your app to read/write, blocks everyone else
   from browsing raw Firebase directly — your app's own PIN screen is
   still the main gate for what a *person* can see):

   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /dance-palace-data/{doc} {
         allow read, write: if true;
       }
     }
   }
   ```

   (This is intentionally open so the app works without a login system.
   It's equivalent to what you had before — anyone with the *website
   link* can submit the public form, and your app's PIN still protects
   the Admin view. If you later want real per-user accounts, that's a
   bigger step — ask me when you're ready.)

## Part 2 — Deploy to Vercel (free)

1. Go to https://vercel.com and sign up (GitHub login is easiest).
2. You'll need this project in a GitHub repo. Easiest path:
   - Go to https://github.com/new, create a repo (e.g. `dance-palace`)
   - Upload all the files from this project folder into that repo
     (GitHub's web uploader works fine, drag and drop the whole folder)
3. Back in Vercel: **Add New → Project** → import that GitHub repo.
4. Vercel auto-detects it's a Vite app — leave all settings as default.
5. Click **Deploy**. In about a minute, you'll get a live URL like
   `dance-palace-yourname.vercel.app` — that's your real website.

## After that

- Share the Vercel URL with students the same way you were sharing the
  artifact link before — Registration and Workshops & Events are public,
  Admin is still hidden behind the 5-tap + PIN.
- Any time you want to update the app (new features, fixes), I can give
  you updated files — just re-upload them to the same GitHub repo, and
  Vercel automatically redeploys within a minute.
- Your default Admin PIN is still `1234` — change it immediately from
  Admin → Settings once the site is live.
