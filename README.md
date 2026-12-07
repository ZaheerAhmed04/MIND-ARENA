# MIND ARENA — Multiplayer Brain Battle & Survival Game

**Tagline:** *Think Fast. Solve Smart. Survive Longer.*

MIND ARENA is a real-time multiplayer mathematical, arithmetic, and logical reasoning survival competition built for Web and Android.

## Architecture Overview

- **Frontend (`client/`)**: React 19 + Vite + Tailwind CSS v4 + Capacitor Android wrapper.
- **Vercel API (`api/`)**: Authenticated serverless endpoints use Firebase Admin SDK for trusted room mutations, answer scoring, and Firestore persistence.
- **Firebase client (`client/src/services/firebase.js`)**: Firebase Authentication (anonymous guest, email/password, optional Google) and Realtime Database listeners for presence, public rooms, lobby, questions, and live standings.
- **Firebase data**: Realtime Database holds compact live room state. Firestore stores profiles, statistics, leaderboard entries, and completed match history. Browser rules deny client writes to game state and scores.

Vercel Functions do not run a continuously scheduled timer. While at least one player is connected, the client sends a throttled heartbeat that advances authoritative game time. If all clients disconnect, progression/finalization resumes on a later request. Never expose the Firebase Admin service-account credential through a `VITE_*` variable.

## Quick Start (Local Development)

1. Install dependencies from the repository root:
   ```bash
   npm ci
   npm ci --prefix client
   npm ci --prefix server
   ```
2. Start Backend & Frontend in separate terminals:
   ```bash
   npm run dev:server
   npm run dev:client
   ```
3. Copy `client/.env.example` to `client/.env.local` and fill all seven browser Firebase settings from Firebase Console. For local API calls, set `VITE_API_URL=http://localhost:4000`.
4. Configure the local server with the server-only Firebase Admin settings from `.env.example`; do not commit credentials. Open `http://localhost:5173` and choose **Create a Room**. Guest play uses Firebase Anonymous Authentication. Use separate browser profiles/devices to test another player.
5. Or build the frontend and run it from the Express server on port `4000`:
   ```bash
   npm run build
   npm start
   ```
   The production Vercel configuration is separate from this legacy Express static hosting mode.

## Running Automated Tests

```bash
npm test
```

## Firebase Console Setup

The project ID and Realtime Database URL supplied for this project are `mind-arena-cfbfd` and `https://mind-arena-cfbfd-default-rtdb.firebaseio.com`. Obtain the remaining web-app configuration values from the Firebase Console; do not guess them.

1. Open the existing project (or create one) in [Firebase Console](https://console.firebase.google.com/).
2. In **Project settings → General → Your apps**, register a Web app. Copy its SDK config values for the `VITE_FIREBASE_*` variables below.
3. In **Authentication → Sign-in method**, enable **Anonymous**. Enable **Email/Password** and **Google** only if you want those options. Add `localhost` and your exact Vercel production domain under **Settings → Authorized domains**; add any preview domains you will test.
4. In **Realtime Database**, create the database and verify the database URL matches `VITE_FIREBASE_DATABASE_URL`. In **Firestore Database**, create a database in production mode.
5. From the repository root, install/sign in to Firebase CLI and deploy both restrictive rule sets:
   ```powershell
   npm install -g firebase-tools
   firebase login
   firebase deploy --only database,firestore --project mind-arena-cfbfd
   ```
6. Create a Google Cloud service account with the Firebase/Realtime Database and Firestore permissions required by Firebase Admin. Generate a service-account JSON key for the Vercel server environment. Store it only as the server-only `FIREBASE_SERVICE_ACCOUNT` variable described below; never commit it or prefix it with `VITE_`.

## Vercel Deployment

Import `ZaheerAhmed04/MIND-ARENA` into Vercel with **Root Directory left at `.` (the repository root)**. Do not set it to `client`: the `api/` serverless functions and root lockfile must also be included. `vercel.json` already specifies:

- Install: `npm ci && npm ci --prefix client`
- Build: `npm run build --prefix client`
- Output: `client/dist`
- SPA fallback rewrite to `index.html`

In **Vercel Dashboard → Project → Settings → Environment Variables**, add the following client values. Use the exact values from Firebase Console → Project settings → General → Your apps:

| Name | Value |
| --- | --- |
| `VITE_FIREBASE_API_KEY` | Web app `apiKey` |
| `VITE_FIREBASE_AUTH_DOMAIN` | Web app `authDomain` |
| `VITE_FIREBASE_DATABASE_URL` | `https://mind-arena-cfbfd-default-rtdb.firebaseio.com` (verify against Realtime Database) |
| `VITE_FIREBASE_PROJECT_ID` | `mind-arena-cfbfd` |
| `VITE_FIREBASE_STORAGE_BUCKET` | Web app `storageBucket` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Web app `messagingSenderId` |
| `VITE_FIREBASE_APP_ID` | Web app `appId` |

Set these for **Production**, **Preview**, and **Development** as needed. Vite embeds `VITE_*` values during build; after adding/changing them, trigger a fresh deployment (Redeploy or push a new commit). Existing deployments do not receive new environment values.

Also add these **server-only** Vercel variables for the API functions:

| Name | Value |
| --- | --- |
| `FIREBASE_PROJECT_ID` | `mind-arena-cfbfd` |
| `FIREBASE_DATABASE_URL` | Exact Realtime Database URL |
| `FIREBASE_SERVICE_ACCOUNT` | Full service-account JSON, stored as a secret environment variable |

Do not add `FIREBASE_SERVICE_ACCOUNT` as `VITE_FIREBASE_SERVICE_ACCOUNT`. The Vercel API validates Firebase ID tokens and uses Admin SDK privileges for room mutations, scoring, and Firestore writes; the browser SDK config alone cannot provide these server privileges. The Firebase Admin credential is not supplied in this repository and must be created/configured by the project owner.

For local Vite development, copy `client/.env.example` to `client/.env.local`. Keep `.env*` files private; `.env.example` is intentionally safe to commit. For Vercel, configure variables in the Dashboard rather than committing a local `.env`.

## Verification and Known Limits

Run the clean install/build and unit tests from the repository root:

```powershell
npm ci
npm ci --prefix client
npm ci --prefix server
npm test
npm run build --prefix client
```

The build and unit tests cannot verify real Firebase sign-in, a live database, multi-browser synchronization, or Vercel deployment unless the Firebase Console setup and Vercel environment values above are present. Test with two separate authenticated browser profiles after deployment. Vercel Functions use a heartbeat-driven game clock; if every client disconnects, game progression pauses until a player reconnects. Firebase and Vercel quotas/charges depend on actual usage.

## Push the Changes

After reviewing the staged diff, use:

```powershell
git add .
git commit -m "Fix Vercel Firebase deployment configuration" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
git push origin main
```

## Android Build (Capacitor)

1. Set `VITE_API_URL=https://your-backend-url` in `client/.env`.
2. Build and sync the Android project:
   ```bash
   cd client
   npx cap add android
   npm run android:sync
   npm run android:open
   ```
