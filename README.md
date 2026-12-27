# Vocalist.ai — Dark English Studio

A compact, dark-studio English learning SPA built with **React + TypeScript + Vite + Tailwind CSS**, backed by **Supabase** (separate logical tables with strict RLS), **Vercel Serverless Functions** (`/api/*`) calling **Gemini (`@google/genai`)**, and a one-way **06:00 AM Vietnam time (ICT)** Telegram reminder via **GitHub Actions**.

## Features & Routes

- `/` **Dashboard** — Honest real-data skill progress ring, mastery/speaking/accuracy bars, 7-day activity chart, mastered/total ratio, completed dialogues count, and 3 interactive feature cards with hover elevation FX.
- `/vocab` **Vocabulary Arena** — Mandatory Review Gate locking new words until forgotten words are checked, daily 10-word queue (prioritizing `vocab_forgotten`) + **+10 More Words**, 3D flip flashcards (`Space` to flip, US English TTS), 6-game interleaved quiz (`audio`, `meaning`, `ipa`, `partial`, `context`, `cloze`) requiring **2 non-consecutive correct checks** to master, and web import (**PDF**, **JSON**, **CSV**, **TXT**).
- `/speaking` **Speaking Studio** — Mode 1 (Shadowing & 2-round Roleplay with adjustable TTS speed) and Mode 2 (Topic Q&A generating ~5 questions scaled by real-world applicability). Includes `MediaRecorder` audio upload to `/api/speaking/grade` for candid Gemini multimodal grading (pronunciation, stress/intonation, honest critique, no inflated scores) and an **Understood** completion button.
- `/music` **Study Music Player** — Persistent YouTube IFrame API player mounted in `AppShell` so playback never stops across route changes. Supports YouTube playlists, single video URLs (with automatic fallback compilation state if embedding is blocked), Spotify/SoundCloud embeds, and direct audio URLs.

## Security Notes (Mandatory)

- **Server-side writes (RLS):** Frontend only uses the `anon` key to read (or never writes directly to `vocab_mastered`/`vocab_forgotten` when strict RLS is enabled); all progress writes, vocabulary imports, and audio grading go through Vercel API routes (`/api/vocab/*`, `/api/speaking/grade`).
- **Auth/Access guard:** Every write API route must verify a project session/token or internal secret before using `SUPABASE_SERVICE_ROLE_KEY`.
- **Secrets boundary:** `SUPABASE_SERVICE_ROLE_KEY` and `GEMINI_API_KEY` live strictly in Vercel Environment Variables / GitHub Secrets and must never be imported into `src/`.

## Architecture

```text
├── api/
│   ├── _lib/serverEnv.ts          # Auth guard, Supabase admin client, Gemini client
│   ├── vocab/review.ts            # POST /api/vocab/review (gate + 2 non-consecutive pass logic)
│   ├── vocab/import.ts            # POST /api/vocab/import (deduplicated batch import)
│   ├── speaking/grade.ts          # POST /api/speaking/grade (Gemini multimodal audio grading)
│   └── speaking/dialogue.ts       # POST /api/speaking/dialogue (roleplay, Q&A, completion)
├── scripts/morning_reminder.mjs   # One-way 06:00 AM ICT Telegram briefing script
├── .github/workflows/
│   └── morning-reminder.yml       # Cron `0 23 * * *` UTC + workflow_dispatch
├── supabase/schema.sql            # Separate logical tables + read-only anon RLS policies
└── src/
    ├── context/                   # StudioContext (Supabase snapshot + token) & MusicContext
    ├── layout/AppShell.tsx        # Top nav, back-to-dashboard, persistent YT player bar
    ├── lib/                       # supabaseClient, apiClient, musicParser, vocabEngine, speech, fileImport
    └── components/
        ├── dashboard/
        ├── vocab/
        ├── speaking/
        ├── music/
        └── shared/
```

## Setup Guide

### 1. Supabase Setup
1. Create a Supabase project.
2. Open the SQL Editor and run [`supabase/schema.sql`](./supabase/schema.sql).
   - Creates `vocab_mastered`, `vocab_unlearned`, `vocab_forgotten`, `review_history`, and `speaking_dialogues`.
   - Enables RLS with `SELECT`-only policies for `anon`. No client-side write policies are added.
3. Copy your Project URL, `anon` public key, and `service_role` secret key (server-side only).

### 2. Local Development
1. Install Node.js 20+ (LTS).
2. Copy `.env.example` to `.env.local` and fill in your values.
3. Run:
   ```bash
   npm install
   npm run dev
   ```
   > Note: Vite alone serves only the SPA. To test `/api/*` serverless routes locally, run `npx vercel dev`.

### 3. Deploy to Vercel (via GitHub)
1. Push this repository to GitHub (never commit `.env` files).
2. Import the repository into Vercel (Vite framework preset, output `dist`).
3. Configure **Vercel Environment Variables**:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `GEMINI_API_KEY`
   - `GEMINI_MODEL` (optional; defaults to `gemini-helium`)
   - `VOCALIST_API_SECRET` (generate a long random token)
4. Open the deployed app, click **Access Key** in the top bar, and paste `VOCALIST_API_SECRET` to unlock writes, imports, and AI audio grading.

### 4. Daily 07:00 AM ICT Telegram Reminder (GitHub Actions)
1. Create a bot via `@BotFather` and copy the bot token (`TELEGRAM_BOT_TOKEN`).
2. Message your bot once, then retrieve your `chat_id` via `https://api.telegram.org/bot<TOKEN>/getUpdates` (`TELEGRAM_CHAT_ID`).
3. In GitHub **Settings → Secrets and variables → Actions**, add these **2** repository secrets:
   - `TELEGRAM_BOT_TOKEN`
   - `TELEGRAM_CHAT_ID`
4. The workflow ([`.github/workflows/morning-reminder.yml`](./.github/workflows/morning-reminder.yml)) runs automatically at `0 0 * * *` UTC (`07:00 AM` Vietnam time, ICT). To test manually, go to **Actions → Morning Telegram Reminder (07:00 AM ICT) → Run workflow**.

## Known Limitations
- **PDF Extraction:** Browser-side extraction via `pdfjs-dist` works only for selectable text PDFs. Scanned/image-only PDFs cannot be OCR'd in the browser; the importer shows a clear warning so you can convert them to TXT/CSV/JSON.
- **TTS & MP3 Export:** Pronunciation playback uses the browser's Web Speech API (`en-US`). Downloadable MP3 export is unavailable without integrating an external server-side TTS API.
- **Audio Upload Size:** Recorded audio is uploaded inline as base64 to Vercel serverless functions (auto-capped at 45s) to stay within serverless payload limits.
- **YouTube Embed Restrictions:** Some YouTube playlists or videos disable third-party iframe embedding (error codes `101`/`150`). The player automatically surfaces a warning and switches to a single fallback Lo-Fi compilation stream. Browser ad-blockers or autoplay policies may require clicking Play once.
