# VidShare

Upload videos and let the other people in your group browse and download them. People sign up with an email and password. The video files are stored in a private **Telegram group** by a Telegram bot. The app is **Next.js 16**, deployed on **Vercel**.

![Browse page](docs/screenshots/browse.png)

| Uploading (Telegram asked us to wait) | Video page |
|---|---|
| ![Upload in progress](docs/screenshots/upload.png) | ![Video page](docs/screenshots/video.png) |

## How it works

Vercel and Telegram both cap how big a single request can be, so a video never travels in one piece:

- **Upload:** the browser splits the video into 4 MB pieces and sends them one at a time. The server forwards each piece to the Telegram group as a document, and saves its Telegram `file_id` in Postgres. When every piece has arrived, the video is marked ready.
- **Download:** the server fetches the pieces from Telegram in order and streams them to the browser as one file. Range requests are supported, so an interrupted download can resume. The browser never sees a Telegram URL, because those URLs contain the bot token.

```
Browser ──4 MB pieces──▶ PUT /api/uploads/:id/chunks/:n ──sendDocument──────▶ Telegram group
Browser ◀──one stream─── GET /api/videos/:id/download   ◀──getFile + fetch─── Telegram group
                                      │
                Postgres (Neon): users, sessions, videos, and where each piece is stored
```

| Limit | Value | What the app does about it |
|---|---|---|
| Vercel request body | 4.5 MB | Sends 4 MB pieces |
| Vercel response body | 4.5 MB, except streamed responses | Streams downloads |
| Vercel function time (Fluid compute) | 300 s on Hobby, 800 s on Pro | Supports Range requests, so downloads can resume |
| Telegram bot upload / download | 50 MB / 20 MB per file | Keeps pieces far below both |
| Telegram messages to one group | 20 per minute | Waits and retries when Telegram says "too many requests" (about 80 MB/min) |

## Set up

You need Node.js 22 or newer, a Telegram account, and a free [Neon](https://neon.tech) account.

### 1. Install

```bash
npm install
cp .env.example .env.local
openssl rand -base64 32    # paste the output into BETTER_AUTH_SECRET in .env.local
```

### 2. Telegram

1. In Telegram, open **@BotFather**, send `/newbot` and follow the steps. Put the token in `TELEGRAM_BOT_TOKEN`.
2. Create a **private group**, add your bot, and make it an **admin** so it can post and delete messages.
3. In the group, send `/start@your_bot_username`.
4. Run `npm run telegram:check`. While `TELEGRAM_CHAT_ID` is empty, it lists the groups your bot has seen. Copy your group's id (it looks like `-1001234567890`) into `.env.local`.
5. Run `npm run telegram:check` again. It uploads, downloads and deletes a small test file, and tells you whether everything works.

Keep using the same bot: a Telegram `file_id` only works for the bot that uploaded the file. Regenerating that bot's token is fine; switching to a different bot is not.

### 3. Database

1. Create a project at [neon.tech](https://neon.tech), or add Neon to your Vercel project from the Marketplace.
2. Put its connection string in `DATABASE_URL`.
3. Create the tables: `npm run db:migrate`

### 4. Run it

```bash
npm run dev
```

Open http://localhost:3000, create an account and upload a video.

## Deploy to Vercel

1. Push this repository to GitHub and import it at [vercel.com/new](https://vercel.com/new).
2. In the project's **Storage** tab, connect **Neon**, which sets `DATABASE_URL`. You can also add `DATABASE_URL` yourself.
3. Under **Settings → Environment Variables**, add the rest of the variables from `.env.example`. Set `BETTER_AUTH_URL` to your production URL, for example `https://your-app.vercel.app`.
4. Create the tables in the production database once. A variable set in the shell wins over `.env.local`, so you can run:
   `DATABASE_URL='<production connection string>' npm run db:migrate`
5. Deploy. Keep **Fluid compute** turned on (it is the default for new projects), because the download route asks for 300 seconds.

Preview deployments work too: the app accepts sign-ins on its own Vercel URLs (production, branch and deployment URLs).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Starts the dev server |
| `npm run build`, `npm start` | Builds for production, then serves the build |
| `npm test` | Runs the tests (no network or secrets needed) |
| `npm run lint`, `npm run typecheck` | Runs ESLint and TypeScript checks |
| `npm run db:generate` | Creates a migration after you change `src/lib/db/schema.ts` |
| `npm run db:migrate` | Applies migrations to `DATABASE_URL` |
| `npm run telegram:check` | Checks the bot token and group, and finds the group id |

## Tests

There are two tests, one for each direction:

- **`tests/upload.test.ts`** uploads a 2.5 MB file in three pieces through the real API routes. Telegram answers one piece with a rate limit (429), and the retry succeeds. The test checks that Telegram received exactly the original bytes, in order, and that the database recorded every piece.
- **`tests/download.test.ts`** streams a stored video back and checks that the bytes match. It also checks that a Range request crossing a piece boundary returns exactly those bytes, and that a signed-out request gets 401.

Only the outside world is faked:

- **Telegram:** faked at the `fetch` level.
- **Database:** in-memory Postgres (PGlite), using the real migrations.
- **Session lookup:** stubbed.

## Limits and risks

- **Upload speed.** A bot can post about 20 messages a minute to a group, so uploads top out near 80 MB per minute. A 200 MB video takes at least 2.5 minutes. When Telegram asks the app to wait, it pauses and resumes on its own, and the page shows a countdown.
- **Download length.** On Vercel's Hobby plan a function stops after 300 seconds (up to 800 on Pro). A very large file on a slow connection can be cut off. Because downloads support Range requests, the browser can resume it.
- **Bandwidth.** Every download streams through your Vercel functions. The Hobby plan includes 100 GB of Fast Data Transfer per month.
- **Vercel's Acceptable Use Policy** forbids using Vercel to "scrape, proxy, act as a VPN, or host media for hot-linking". Here, downloads require sign-in and there are no public or embeddable links. Keep it that way, and move downloads to a separate server if traffic grows.
- **Telegram is not a guaranteed file store.** It may restrict bots used as bulk storage, and it offers no service guarantee. Keep the originals of anything important somewhere else.
- **User content.** People can upload anything. Before you open the app to people you don't know, plan how to handle copyright or abuse reports.

## Choices made

- You must sign in to browse and download, not only to upload.
- Uploaders appear by display name. Other users' emails are never shown.
- There is no email verification or password reset yet. Both need an email provider (for example Resend), which Better Auth supports.
- Next.js 16 runs with Cache Components (the default for new apps). Each page is a prerendered shell, and anything that depends on the signed-in user streams in behind `<Suspense>`.
- An upload that is abandoned partway stays hidden, with status `uploading`.

## Next steps (not built yet)

- Email verification and password reset.
- Sign-in with Google or GitHub.
- Playing videos in the browser. The download route already supports Range requests.
- Thumbnails and search.
- Editing and deleting videos, and moderation.
- Resuming an upload after a page reload.
- A pool of several bots, for faster uploads.
- Cleaning up abandoned uploads.
- Bigger pieces. Vercel's 20 MiB request-body public beta would allow `UPLOAD_CHUNK_MB=16`, which sends 4× fewer Telegram messages.

## Project structure

```
src/
  app/                          pages and API routes
    api/uploads/…               start an upload, receive a piece, finish
    api/videos/[id]/download    streaming download (Range supported)
    api/auth/[...all]           Better Auth
  components/                   upload form, video card, header, auth forms (ui/ is shadcn)
  lib/
    telegram.ts                 small Telegram Bot API client (fetch only)
    videos.ts                   upload, download and browse logic
    range.ts                    HTTP Range parsing
    auth.ts, session.ts         Better Auth setup and session helpers
    env.ts                      environment variables, checked on first use
    db/                         Drizzle schema (auth tables are generated)
  proxy.ts                      sends signed-out visitors to the login page
drizzle/                        SQL migrations
scripts/                        db:migrate and telegram:check
tests/                          the two tests and their fakes
docs/PROMPT.md                  the build prompt this project was made from
```
