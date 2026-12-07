# MIND ARENA — Multiplayer Brain Battle & Survival Game

**Tagline:** *Think Fast. Solve Smart. Survive Longer.*

MIND ARENA is a real-time multiplayer mathematical, arithmetic, and logical reasoning survival competition built for Web and Android.

## Architecture Overview

- **Frontend (`client/`)**: React 19 + Vite + Tailwind CSS v4 + Socket.IO Client + Capacitor Android wrapper.
- **Backend (`server/`)**: Node.js + Express + Socket.IO authoritative game engine with JWT authentication and rate limiting.
- **Database (`server/src/db/`)**:
  - **Zero-config Local Mode**: Built-in `node:sqlite` (`server/data/mind_arena.sqlite`). The app starts an anonymous guest session automatically; no sign-in is needed to play.
  - **Firebase Mode**: Firebase Realtime Database stores users, questions, rooms, match history, statistics, and leaderboard data. The server uses Firebase Admin SDK credentials; database rules deny direct client access.
  - **Optional Supabase Mode**: Configure `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` and apply `supabase/migrations/001_initial_schema.sql`.

## Quick Start (Local Development)

1. Install dependencies:
   ```bash
   npm run install:all
   ```
2. Start Backend & Frontend in separate terminals:
   ```bash
   npm run dev:server
   npm run dev:client
   ```
3. Open `http://localhost:5173` and choose **Create a Room**. Guest play starts automatically with no sign-in. Use separate browser profiles or devices for other players in a multiplayer match.
4. Or build the frontend and run everything from the Express server on port `4000`:
   ```bash
   npm run build
   npm start
   ```

## Running Automated Tests

```bash
npm test
```

## Deploying the Multiplayer Game

The Vercel deployment serves the Vite frontend. The authoritative Express + Socket.IO game server must run separately on Cloud Run; Firebase Realtime Database is its persistent store. This preserves the existing real-time game protocol without exposing admin credentials to browsers.

### 1. Connect Firebase

1. Create a Firebase project in the [Firebase Console](https://console.firebase.google.com/) and create a Realtime Database. Copy its database URL (for example, `https://<database-name>.firebasedatabase.app`).
2. From the repository root, install/use the Firebase CLI, sign in, and deploy the restrictive rules in `database.rules.json`:
   ```bash
   npm install -g firebase-tools
   firebase login
   firebase deploy --only database --project <FIREBASE_PROJECT_ID>
   ```
3. In Google Cloud Console, create a runtime service account for Cloud Run and grant it the **Firebase Realtime Database Admin** role. Also create a Secret Manager secret named `mind-arena-jwt-secret` containing a long, random JWT signing secret, then grant the runtime service account access to that secret. Do not download or commit a service-account JSON key; Cloud Run uses its attached service identity.

### 2. Create the Vercel project and get its URL

Push this repository to GitHub, then import it in Vercel. Keep the project root as the repository root; the included `vercel.json` builds and serves `client/`. Make the initial deployment to get the production domain. The game will not connect to its backend until `VITE_API_URL` is added in the final step.

### 3. Deploy the multiplayer backend without installing Docker

Install the Google Cloud CLI, sign in, and select the same Google Cloud project linked to Firebase:

```powershell
gcloud auth login
gcloud config set project <FIREBASE_PROJECT_ID>
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com
```

After you have a Vercel production URL, run this from the `server` folder. Cloud Run builds the Node.js app from source using Google Cloud Build; Docker does not need to be installed on your computer. Replace the example values with your Firebase database URL, Vercel origin, project ID, and service-account name:

```powershell
cd "D:\MIND ARENA\server"
gcloud run deploy mind-arena-api `
  --source . `
  --region asia-south1 `
  --allow-unauthenticated `
  --service-account mind-arena-run@<FIREBASE_PROJECT_ID>.iam.gserviceaccount.com `
  --min 1 `
  --max 1 `
  --timeout 3600 `
  --set-env-vars "FIREBASE_DATABASE_URL=https://<DATABASE_NAME>.firebasedatabase.app,CORS_ORIGIN=https://<VERCEL_DOMAIN>" `
  --set-secrets "JWT_SECRET=mind-arena-jwt-secret:latest"
```

Keep the maximum instance count at one: active rooms and matches are held in server memory, so multiple instances would split multiplayer state. One continuously available instance may incur Cloud Run charges.

### 4. Connect Vercel to the backend

Add the Vercel environment variable `VITE_API_URL` with the Cloud Run service URL (no trailing slash), then redeploy. Confirm `https://<CLOUD_RUN_URL>/api/health` responds, then test room creation and joining from separate browsers/devices on the Vercel site.

The game still creates anonymous guest sessions; Firebase Auth is not required. Firebase Realtime Database and a continuously running Cloud Run instance may incur usage charges. Active rooms and matches are kept in server memory, so a backend restart ends ongoing matches.

## Android Build (Capacitor)

1. Set `VITE_API_URL=https://your-backend-url` in `client/.env`.
2. Build and sync the Android project:
   ```bash
   cd client
   npx cap add android
   npm run android:sync
   npm run android:open
   ```
