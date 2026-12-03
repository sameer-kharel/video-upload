# VidShare

Share files with the people you choose. Users sign up with a username and email, create **workspaces**, and add friends by username, by email or with an invite link. Only a workspace's members can see and download its files, and everyone also has a private **Personal** workspace. Any file type works (videos, photos, music, PDFs…). Storage is a private Telegram group behind the scenes (never shown in the app); the app is **Next.js 16** on **Vercel**.

![Dashboard](docs/screenshots/browse.png)

| Upload (with a real preview) | File page | Phone |
|---|---|---|
| ![Upload](docs/screenshots/upload.png) | ![File page](docs/screenshots/video.png) | ![Phone](docs/screenshots/phone.png) |

## How it works

Vercel and Telegram both cap how big a single request can be, so a file never travels in one piece:

- **Upload:** the browser splits the file into 4 MB pieces and sends 3 at a time. The server forwards each piece to the Telegram group as a document, and saves its Telegram `file_id` in Postgres. When every piece has arrived, the file is marked ready.
- **Download:** the browser asks for 4 pieces at a time. The server fetches each one from Telegram and passes it on, and the browser joins them into the original file. The same route can also stream the whole file in order, with Range requests, so the browser's own downloader can resume an interrupted download. The browser never sees a Telegram URL, because those URLs contain the bot token.

```
Browser ──4 MB pieces──▶ PUT /api/uploads/:id/chunks/:n ──sendDocument──────▶ Telegram group
Browser ◀──one stream─── GET /api/videos/:id/download   ◀──getFile + fetch─── Telegram group
                                      │
          Postgres (Supabase or Neon): users, sessions, files, and where each piece is stored
```

| Limit | Value | What the app does about it |
|---|---|---|
| Vercel request body | 4.5 MB | Sends 4 MB pieces |
| Vercel response body | 4.5 MB, except streamed responses | Streams downloads |
| Vercel function time (Fluid compute) | 300 s on Hobby, 800 s on Pro | Supports Range requests, so downloads can resume |
| Telegram bot upload / download | 50 MB / 20 MB per file | Keeps pieces far below both |
| Telegram messages to one group | 20 per minute | Waits and retries when Telegram says "too many requests" (about 80 MB/min) |

## Workspaces and sharing

- **Personal workspace:** every account gets one. Only you can see what's in it.
- **Shared workspaces:** anyone can create one (they become its owner). The owner adds people who already have an account by **@username or email**, or shares an **invite link** (`/join/…`). Someone without an account who opens the link signs up and lands back on the invite.
- **Who can do what:** members can see, upload and download every file in the workspace. Only the owner can add or remove people, rename the workspace or make a new invite link (the old link stops working). Members can leave.
- **Public photo link (like sharing a folder in Google Drive):** the owner of a shared workspace presses **Share** and turns on **Anyone with the link**. The link (`/s/…`) opens a photo gallery that anyone can view without an account: a grid of previews, a full-screen viewer (arrows, swipe, keyboard), and a download button for the original. Only photos are shown, including ones added later. Videos, music, documents, descriptions and uploader names stay private to members. Members see a **Public photos** badge on the workspace, and the upload screen warns that a photo will be public. The owner can turn the link off (it stops working at once) or make a new one (the old one stops working). Personal workspaces can't have a public link.
- **Deleting files:** the person who uploaded a file, or the workspace owner, can delete it from its page. It disappears for everyone at once, and its pieces are then removed from the Telegram group. Telegram only lets a bot delete its own messages for 48 hours, unless it's an admin with **Delete messages** permission, so keep the bot an admin.
- **Privacy:** a file belongs to exactly one workspace. Anyone who isn't a member gets "not found" for its page and its download, as if it didn't exist.
- **Accounts:** usernames are 3–30 letters, numbers, `.` or `_`. You can log in with your email or your username, and change your name and username on the Account page.

Existing data is migrated automatically: each existing user gets a username (from their email, changeable on the Account page) and a Personal workspace, and their earlier uploads move into it.

## Security

- **Sign-in protection:** after 3 sign-in or sign-up attempts within 10 seconds from one address, the next ones are refused for a moment ("Too many attempts"). The counts are kept in the database, because Vercel runs many copies of the app that don't share memory.
- **Private by default:** every page and API route except sign-in, sign-up and public photo links needs a session, and every file request checks workspace membership. `robots.txt` asks search engines to skip the private pages and public links.
- **Public photo links:** the secret in the link is random (18 bytes), and only photos in that one workspace can be fetched with it. Other websites can't embed (hot-link) the photos (`Cross-Origin-Resource-Policy`). Browsers and Vercel's CDN may keep a copy of a public photo for up to 5 minutes, so after the link is turned off, a photo someone already opened can stay reachable for that long.
- **Browser protections:** pages can't be shown in another site's frame, file types are never guessed, private links aren't sent to other sites as the referrer, and HTTPS is enforced.
- **Database:** row level security is on for every table, so Supabase's public Data API can't read anything. Only this app, connecting as the tables' owner, can.

## Uploads and downloads

Files move in several parts at once: 3 parts in parallel when uploading, 4 when downloading. Both screens show a smooth percentage, the amount done, the speed and the time left. If the storage service asks the app to slow down, every part pauses and continues on its own ("The server is busy. Continuing in 3 s"). A failed upload can be retried from where it stopped. Files over 1 GB are handed to the browser's own downloader instead.

## Many files and folders

Pick several files, press **Upload a folder**, or drag a folder onto the upload area (folders inside it are included). The screen lists every file, with its folder path, and says which ones won't be uploaded (empty, or over `MAX_UPLOAD_MB`). Hidden and system files (`.DS_Store`, `.git/…`, `Thumbs.db`, `__MACOSX`) are left out. A folder can go into an existing workspace, or into a **new workspace named after the folder**, which you can then share like any other.

Files upload one after another, with one overall percentage and a status for each file. Each file's title comes from its name, and its description says which folder it came from. If a file fails, the others still upload, and **Retry** sends the failed ones again from where they stopped. **Cancel** stops after the current file, and **Continue** picks up from there. There's no limit on how many files go at once; set `MAX_FILES_AT_ONCE` if you want one (0, the default, means no limit).

A Telegram bot can post about 20 messages a minute to a group, so a folder of many small files takes a while: roughly 3 seconds per file (and per 4 MB of a large one). The page pauses on its own when Telegram asks it to wait.

## File types

Any file type can be uploaded: videos, photos, music, PDFs, Office documents, ZIPs, files with no extension. Telegram stores every piece as a plain document, so photos and videos are never compressed, and the download is byte-for-byte the original. Downloads are always served as attachments, sandboxed and never "sniffed", so an uploaded HTML or SVG file can't run as a page on the site. The only limit is size (`MAX_UPLOAD_MB`, 200 MB by default).

## Set up

You need Node.js 22 or newer and a Telegram account. **The only settings you have to fill in are `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`.** Everything else has a working default (see [.env.example](.env.example)).

### 1. Install

```bash
npm install
cp .env.example .env.local
```

### 2. Telegram

1. In Telegram, open **@BotFather**, send `/newbot` and follow the steps. Put the token in `TELEGRAM_BOT_TOKEN`.
2. Create a **private group**, add your bot, and make it an **admin** so it can post and delete messages.
3. In the group, send `/start@your_bot_username`.
4. Run `npm run telegram:check`. While `TELEGRAM_CHAT_ID` is empty, it lists the groups your bot has seen. Copy your group's id (it looks like `-1001234567890`) into `.env.local`.
5. Run `npm run telegram:check` again. It uploads, downloads and deletes a small test file, and tells you whether everything works.

Keep using the same bot: a Telegram `file_id` only works for the bot that uploaded the file. Regenerating that bot's token is fine; switching to a different bot is not.

### 3. Run it

```bash
npm run dev
```

Open the address it prints (usually http://localhost:3000), create an account and upload a file.

Locally you don't need a database account. When `DATABASE_URL` is empty, the app creates a real Postgres database in the `.data/` folder (PGlite) and sets up its tables when it starts. Your data stays there between restarts. Delete `.data/` to start fresh.

## Database: Supabase (or Neon)

For production you need a hosted Postgres. Both work; the app picks the right driver from the address (Neon addresses use Neon's HTTP driver, everything else uses postgres.js).

**Supabase**

1. Create a project at [supabase.com](https://supabase.com) (New project). Choose a **database password** and keep it; pick the region closest to your users (and set the same region for your Vercel functions).
2. When it's ready, click **Connect** at the top of the dashboard and copy the **Transaction pooler** connection string. It looks like `postgresql://postgres.<project-ref>:[YOUR-PASSWORD]@aws-0-<region>.pooler.supabase.com:6543/postgres`.
3. Replace `[YOUR-PASSWORD]` with your database password. If it contains special characters, URL-encode them (`@` → `%40`, `#` → `%23`, `/` → `%2F`).
4. Put it in `.env.local` as `DATABASE_URL=…` (and later in Vercel), then run `npm run db:migrate` to create the tables.

Notes:
- Use the **pooler** address, not the "Direct connection" (`db.<ref>.supabase.co`): the direct one is IPv6-only on the free plan and fails on networks without working IPv6. The pooler works over IPv4.
- The transaction pooler doesn't support prepared statements; the app already turns them off.
- If you ever see queries hang, try the **Session pooler** string instead (same host, port 5432).
- Supabase publishes tables through its Data API. The migrations turn on row level security for every table, so that API can't read them; only this app (which connects as the tables' owner) can.

**Neon:** create a project at [neon.tech](https://neon.tech) (or connect it from Vercel's **Storage** tab, which sets `DATABASE_URL` for you) and use its connection string the same way.

Switching databases starts empty: accounts and file records in `.data/` aren't copied over.

## Deploy to Vercel

Vercel can't keep a database file between requests, so in production the app uses a hosted Postgres (Supabase or Neon, see above) instead of the local database:

1. Push this repository to GitHub and import it at [vercel.com/new](https://vercel.com/new).
2. Under **Settings → Environment Variables**, add `DATABASE_URL` (your Supabase transaction pooler string, or Neon's), `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` and `BETTER_AUTH_SECRET` (`openssl rand -base64 32`). Optionally set `MAX_UPLOAD_MB` (1–2048, default 200) and `MAX_FILES_AT_ONCE` (0 = no limit, the default).
3. Deploy. Every build creates or updates the database tables first (`vercel.json` runs `npm run db:migrate`). If `DATABASE_URL` is missing, the build stops and tells you so.

Keep **Fluid compute** turned on (it is the default for new projects), because the download route asks for 300 seconds. Sign-in works on your production URL and on preview deployments without any extra setting. If you add your own domain, also set `BETTER_AUTH_URL` to it.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Starts the dev server |
| `npm run build`, `npm start` | Builds for production, then serves the build |
| `npm test` | Runs the tests (no network or secrets needed) |
| `npm run lint`, `npm run typecheck` | Runs ESLint and TypeScript checks |
| `npm run db:generate` | Creates a migration after you change `src/lib/db/schema.ts` |
| `npm run db:migrate` | Applies migrations to the database in `DATABASE_URL` (Supabase, Neon or any Postgres). The local database does this by itself, and Vercel runs it on every build |
| `npm run telegram:check` | Checks the bot token and group, and finds the group id |

## Tests

There are two tests, one for each direction:

- **`tests/upload.test.ts`** uploads a 2.5 MB file in three pieces through the real API routes. Telegram answers one piece with a rate limit (429), and the retry succeeds. The test checks that Telegram received exactly the original bytes, in order, and that the database recorded every piece.
- **`tests/download.test.ts`** streams a stored video back to a workspace member and checks that the bytes match. It also checks that a Range request crossing a piece boundary returns exactly those bytes, that someone outside the workspace gets 404 and a signed-out request gets 401. Then it turns on the public photo link: only the owner can, anyone with the link gets the photo (and not the video), and a replaced or disabled link stops working. Finally it deletes the file: another member gets 403, the uploader succeeds, and the stored pieces are removed from Telegram.

Only the outside world is faked:

- **Telegram:** faked at the `fetch` level.
- **Database:** in-memory Postgres (PGlite), using the real migrations.
- **Session lookup:** stubbed.

## Limits and risks

- **Upload speed.** A bot can post about 20 messages a minute to a group, so uploads top out near 80 MB per minute. A 200 MB video takes at least 2.5 minutes. When Telegram asks the app to wait, it pauses and resumes on its own, and the page shows a countdown.
- **Download length.** On Vercel's Hobby plan a function stops after 300 seconds (up to 800 on Pro). A very large file on a slow connection can be cut off. Because downloads support Range requests, the browser can resume it.
- **Bandwidth.** Every download, and every photo opened from a public link, streams through your Vercel functions. The Hobby plan includes 100 GB of Fast Data Transfer per month.
- **Vercel's Acceptable Use Policy** forbids using Vercel to "scrape, proxy, act as a VPN, or host media for hot-linking". Here, downloads require sign-in and there are no public or embeddable links. Keep it that way, and move downloads to a separate server if traffic grows.
- **Telegram is not a guaranteed file store.** It may restrict bots used as bulk storage, and it offers no service guarantee. Keep the originals of anything important somewhere else.
- **User content.** People can upload anything. Before you open the app to people you don't know, plan how to handle copyright or abuse reports.

## Choices made

- You must sign in to browse and download, not only to upload.
- Uploaders appear by display name. Other users' emails are never shown.
- If `BETTER_AUTH_SECRET` isn't set, the secret that signs sessions is derived from the bot token, which is already a server-only secret. That way the Telegram variables are all you need. If you change the bot token, everyone has to log in again.
- There is no email verification or password reset yet. Both need an email provider (for example Resend), which Better Auth supports.
- Next.js 16 runs with Cache Components (the default for new apps). Each page is a prerendered shell, and anything that depends on the signed-in user streams in behind `<Suspense>`.
- An upload that is abandoned partway stays hidden, with status `uploading`.

## Next steps (not built yet)

- Email verification and password reset.
- Sign-in with Google or GitHub.
- Playing videos in the browser. The download route already supports Range requests.
- Search.
- "Download all" as a ZIP on public photo links, and public links for videos.
- Editing a file's title and description, and moderation.
- Deleting a whole workspace.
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
    db/                         Drizzle schema, and the Supabase/Neon/local PGlite connection
  instrumentation.ts            starts the local database when DATABASE_URL is empty
  proxy.ts                      sends signed-out visitors to the login page
drizzle/                        SQL migrations
scripts/                        db:migrate and telegram:check
tests/                          the two tests and their fakes
docs/PROMPT.md                  the build prompt this project was made from
```
