# MIND ARENA — Multiplayer Brain Battle & Survival Game

**Tagline:** *Think Fast. Solve Smart. Survive Longer.*

MIND ARENA is a real-time multiplayer mathematical, arithmetic, and logical reasoning survival competition built for Web and Android.

## Architecture Overview

- **Frontend (`client/`)**: React 19 + Vite + Tailwind CSS v4 + Socket.IO Client + Capacitor Android wrapper.
- **Backend (`server/`)**: Node.js + Express + Socket.IO authoritative game engine with JWT authentication and rate limiting.
- **Database (`supabase/migrations/001_initial_schema.sql` & `server/src/db/`)**:
  - **Zero-config Local Mode**: Built-in `node:sqlite` (`server/data/mind_arena.sqlite`) using the exact 10-table schema (`users`, `player_profiles`, `rooms`, `room_players`, `questions`, `matches`, `match_players`, `player_answers`, `player_statistics`, `leaderboard`). The app starts an anonymous guest session automatically; no sign-in or Supabase setup is needed to play.
  - **Production Supabase Mode**: Configure `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in `.env` and apply `supabase/migrations/001_initial_schema.sql` to run on Supabase PostgreSQL + Supabase Auth.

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

## Android Build (Capacitor)

1. Set `VITE_API_URL=https://your-backend-url` in `client/.env`.
2. Build and sync the Android project:
   ```bash
   cd client
   npx cap add android
   npm run android:sync
   npm run android:open
   ```
