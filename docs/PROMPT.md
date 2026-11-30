# Build prompt: VidShare — upload & download videos, stored in a Telegram group (Next.js on Vercel)

## 1. Role and goal

You are a senior full-stack engineer. Build a production-quality MVP in this folder (empty except `docs/`): a web app where people sign up with email and password, upload videos, and other signed-in people browse and download them. The video bytes live in a private Telegram group, sent there by a Telegram bot. The app is Next.js, deployed on Vercel.

Working name: **VidShare**. Keep it in one constant so it's easy to rename.

Work autonomously. Where this spec is silent, pick the simplest robust option and note the assumption in the README. Don't stop for credentials: build and test against fakes, then tell the user exactly which values to fill in.

## 2. Platform limits that shape the design (read before coding)

Checked on 2026-11-30. The architecture in sections 5–6 exists because of these limits. Don't replace it with a single large upload or a redirect to Telegram.

| Limit | Value | What the app does about it |
|---|---|---|
| Vercel Function request body | 4.5 MB | The browser splits each video into 4 MiB chunks, one request per chunk. |
| Vercel Function response body | 4.5 MB, **except streamed responses** | Downloads are streamed, never buffered whole. |
| Vercel max duration (Fluid compute) | Hobby 300 s · Pro 800 s | The download route sets `maxDuration` and supports HTTP Range, so a cut-off download can resume. |
| Telegram bot upload (`sendDocument`) | 50 MB per file | Each chunk is its own Telegram document, far below the cap. |
| Telegram bot download (`getFile`) | 20 MB per file | Chunks stay below it, so Telegram doesn't cap total video size. |
| Telegram group send rate | 20 messages / minute per group | Uploads top out near 80 MB/min. Pass Telegram's 429 `retry_after` back to the browser, which waits and retries. Default max upload: 200 MB. |
| Telegram file URL | `https://api.telegram.org/file/bot<TOKEN>/<file_path>` | It contains the bot token, so the browser must never see it. Downloads are proxied through our route. |
| Telegram `file_id` | Works only for the bot that received the file | Also store `chat_id` + `message_id`. Never switch to a different bot (rotating the same bot's token is fine). |
| Vercel Acceptable Use Policy | Forbids using Vercel to "scrape, proxy, act as a VPN, or host media for hot-linking" | Downloads serve only our own stored videos, to signed-in users. No public embed or hot-link URLs. |

## 3. Stack (decided)

- **Next.js**, latest stable (16.4.6 when written), App Router, TypeScript strict, `src/` directory, npm, Node 22.
- **UI:** Tailwind CSS v4, shadcn/ui, lucide-react icons, sonner toasts.
- **Auth:** Better Auth with email + password, database sessions in cookies, Drizzle adapter.
- **Database:** Postgres on Neon (add it through the Vercel Marketplace so `DATABASE_URL` is injected), Drizzle ORM, drizzle-kit migrations.
- **Telegram:** plain `fetch` + `FormData` against the Bot API. No Telegram SDK.
- **Validation:** zod.
- **Tests:** Vitest, with PGlite (in-memory Postgres) standing in for Neon.

Use the conventions of the installed versions, not older habits. For example, Next 16 names middleware `proxy.ts`, and route-handler `params` is a Promise you must await. If you're unsure about an API, read the docs for the installed version.

## 4. Data model

Generate Better Auth's tables (`user`, `session`, `account`, `verification`) with Better Auth's CLI for Drizzle, then add:

**`videos`**
- `id` uuid primary key
- `user_id` → `user.id`, on delete cascade
- `title` (1–120 chars), `description` (up to 2000, nullable)
- `file_name`, `mime_type`, `size_bytes` (bigint)
- `chunk_size`, `total_chunks` (int)
- `status`: `uploading` | `ready` | `failed`
- `download_count` int, default 0
- `created_at`, `completed_at`
- Indexes on (`status`, `created_at` desc) and (`user_id`)

**`video_chunks`**
- Primary key (`video_id`, `chunk_index`); `video_id` → `videos.id`, on delete cascade
- `size_bytes`, `sha256`
- `tg_chat_id` (text), `tg_message_id` (bigint), `tg_file_id`, `tg_file_unique_id`
- `created_at`

## 5. Upload flow

1. **The browser checks the file.** The extension must be one of mp4, mov, webm, mkv, m4v, avi (derive the MIME type from the extension when the browser reports none). The size must be above 0 and at most `MAX_UPLOAD_MB`.
2. **`POST /api/uploads`** `{ title, description?, fileName, mimeType, sizeBytes }`. The server re-validates, inserts a `videos` row with status `uploading`, and returns `{ videoId, chunkSize, totalChunks }`.
3. **`PUT /api/uploads/{videoId}/chunks/{index}`**, one chunk at a time. The body is the raw bytes from `file.slice()` (`application/octet-stream`). The server:
   - requires the session of the video's owner; the video must be `uploading` and `index` must be in range;
   - rejects the chunk unless its length is exactly `chunk_size` (or the remainder, for the last chunk), which also catches truncated bodies;
   - computes SHA-256, then calls `sendDocument` to `TELEGRAM_CHAT_ID` with filename `{videoId}.part{index, zero-padded}`, caption `{videoId} {index+1}/{total}`, `disable_content_type_detection=true` and `disable_notification=true`;
   - upserts the chunk row, so re-sending the same index is safe.

   If Telegram returns 429, respond 429 with a `Retry-After` header and `{ retryAfter }`. The browser waits that long and retries the same chunk. Other Telegram failures return 502. The browser retries those with backoff, up to 3 attempts, then shows an error.
4. **`POST /api/uploads/{videoId}/complete`** checks that every chunk exists and that their sizes add up to `size_bytes`, then sets status `ready`. If chunks are missing, return 400 listing them.

Use Route Handlers for these endpoints, not Server Actions (Server Actions have a small default body limit). Set `runtime = 'nodejs'` and `maxDuration = 60` on the chunk route. Put a timeout on every Telegram call.

## 6. Download flow

**`GET /api/videos/{id}/download`** is for signed-in users only, and the video must be `ready`.

- Load the chunk rows in order. Return a `ReadableStream` that, for each chunk it needs, calls `getFile`, fetches the file from Telegram and enqueues the bytes. Holding one chunk in memory at a time and slicing it is fine. Abort the in-flight fetch if the client disconnects. Optional: prefetch the next chunk while the current one drains.
- Headers:
  - `Content-Type` (the stored MIME type) and `Content-Length`
  - `Content-Disposition: attachment`, with an ASCII `filename=` fallback plus RFC 5987 `filename*=UTF-8''…`
  - `Accept-Ranges: bytes`
  - `ETag` and `Last-Modified` (content never changes once ready)
  - `Cache-Control: private, no-store`
- Single-range requests (`Range: bytes=start-end`, including open-ended) return 206 with `Content-Range`. Map the range to chunk indexes using `chunk_size`, and slice the first and last chunk. Unsatisfiable ranges return 416.
- Increment `download_count` only for requests that start at byte 0.
- Set `runtime = 'nodejs'` and `maxDuration = 300` (the Hobby maximum; keep it in one constant).
- Never redirect to, log or return a Telegram file URL.

The Download button is a plain `<a href="/api/videos/{id}/download">`, so the browser's own download manager handles the transfer. Don't fetch the file into a Blob.

## 7. Pages and UI

Aim for calm, uncluttered and obvious: someone should be able to upload their first video without reading instructions.

- **Header:** app name, Browse, Upload, and a user menu with the display name and Log out. Signed-out visitors see Log in and Sign up.
- **`/`**
  - Signed out: a short hero with Sign up and Log in.
  - Signed in: the newest `ready` videos as cards (title, uploader display name, size, relative date, download count, Download button), 24 per page, plus an empty state that links to Upload.
- **`/signup`:** display name, email, password (min 8 characters) and confirm password, with inline validation and clear errors (e.g. "That email is already registered. Log in instead?"). After sign-up the user is signed in and lands on `/`.
- **`/login`:** email and password. Afterwards, redirect to `?next=`, accepting relative paths only so it can't be used as an open redirect.
- **`/upload`** (signed in):
  - a drag-and-drop zone with a file-picker fallback, and a preview of the file's name, size and type;
  - title (prefilled from the file name) and an optional description;
  - a progress bar with percent, MB sent / total and chunk x of y;
  - a visible note during rate-limit waits ("Telegram is rate-limiting. Resuming in 23 s");
  - Cancel, and a warning if the user tries to leave mid-upload;
  - on error, Retry continues from the failed chunk;
  - on success, "View video" and "Upload another".
- **`/videos/[id]`** (signed in): title, description, uploader, date, size, download count and a large Download button. Return 404 if the video doesn't exist or isn't `ready`.

Design rules:
- Neutral palette with one accent color, generous whitespace, and rounded cards with subtle borders. Light and dark themes follow the system setting.
- Mobile-first; works at 360 px wide.
- Every async action has loading, success and error states. Show skeletons while lists load, and never show raw error dumps.
- Accessible: labelled inputs, visible focus, a keyboard-operable dropzone, `aria-live` upload progress, WCAG AA contrast.
- Human-readable sizes ("48.2 MB") and relative dates ("3 hours ago").
- Show uploaders by display name. Never show another user's email.

## 8. Auth and security

- Use Better Auth email + password, with the handler mounted at `/api/auth/[...all]` and the Better Auth browser client for the forms. Keep its built-in rate limiting on.
- Skip email verification and password reset for now (both need an email provider) and list them as next steps.
- Add one server helper, e.g. `getSessionUser(request)`, that reads the session from the request headers. Every API route calls it, and the chunk-upload and complete routes also check ownership.
- Protect pages in server components: a protected layout that redirects to `/login?next=…`. If you also add `proxy.ts`, leave `/api/*` out of its matcher. The routes check auth themselves, and upload bodies shouldn't pass through proxy.
- `TELEGRAM_BOT_TOKEN` is server-only: never `NEXT_PUBLIC_`, never imported into client components, never logged. The token is part of every Telegram URL, so never log or return those URLs, or errors that contain them. Add `import 'server-only'` to modules that read secrets.
- Validate all input with zod, enforce `MAX_UPLOAD_MB` on the server, and sanitize filenames before putting them in `Content-Disposition`.

## 9. Environment

Commit a `.env.example`. create-next-app's `.gitignore` ignores `.env*`, so add `!.env.example`. Validate env with zod on first use, and fail with a message that names the missing variable.

```
DATABASE_URL=            # Neon Postgres connection string
BETTER_AUTH_SECRET=      # 32+ random chars: openssl rand -base64 32
BETTER_AUTH_URL=http://localhost:3000
TELEGRAM_BOT_TOKEN=      # from @BotFather
TELEGRAM_CHAT_ID=        # private group id, e.g. -1001234567890
MAX_UPLOAD_MB=200
UPLOAD_CHUNK_MB=4        # keep at 4 under Vercel's default 4.5 MB request limit
```

**`npm run telegram:check`** (`scripts/check-telegram.ts`, loads `.env.local`):
1. Calls `getMe`.
2. If `TELEGRAM_CHAT_ID` is empty, calls `getUpdates` and prints the title and id of each chat seen.
3. Otherwise calls `getChat`, sends a tiny test document, deletes it, and prints a clear pass/fail.
4. If Telegram answers with `migrate_to_chat_id` (the group was upgraded to a supergroup), prints the new id.

## 10. Tests: exactly two

The user asked for two tests: one for upload and one for download. Write exactly two test cases, in two files. `npm test` must pass with no network and no secrets.

Exercise the real route handlers, the real Telegram client code and real SQL. Fake only the outside world:
- **Telegram:** an in-memory fake at the HTTP boundary (`vi.stubGlobal('fetch', …)` or MSW). It implements `sendDocument` (stores the bytes, returns `message_id` / `file_id`), `getFile` and the file-download URL, and can be told to answer one call with 429.
- **Database:** PGlite + Drizzle with the real migrations applied.
- **Session:** mock the `getSessionUser` helper.
- Set `UPLOAD_CHUNK_MB=1` in tests, so a ~2.5 MB buffer becomes 3 chunks with the last one partial.
- If modules use `import 'server-only'`, alias it to an empty module in the Vitest config.

1. **`tests/upload.test.ts`**: "uploads a video to the Telegram group in chunks".
   - Steps: init, PUT 3 chunks, complete. The fake returns 429 (`retry_after: 1`) the first time the second chunk (index 1) is sent.
   - Assert that PUT returns 429 with `Retry-After: 1`, and that the retry succeeds.
   - Assert the fake received exactly 3 documents for `TELEGRAM_CHAT_ID`, in order, and that their concatenated bytes have the same SHA-256 as the original.
   - Assert there are 3 `video_chunks` rows with file ids, and the video is `ready`.
2. **`tests/download.test.ts`**: "streams the original video back".
   - Seed a `ready` video directly (DB rows + bytes in the fake).
   - Assert 200 with correct `Content-Type`, `Content-Length` and `Content-Disposition`, and that the body's SHA-256 matches the original.
   - Assert a Range request that crosses a chunk boundary returns 206 with exactly those bytes.
   - Assert a request without a session returns 401.

## 11. Suggested structure

```
src/
  app/
    page.tsx                                  # landing / browse
    login/page.tsx   signup/page.tsx
    upload/page.tsx
    videos/[id]/page.tsx
    api/auth/[...all]/route.ts
    api/uploads/route.ts
    api/uploads/[id]/chunks/[index]/route.ts
    api/uploads/[id]/complete/route.ts
    api/videos/[id]/download/route.ts
  components/          # ui/ (shadcn), header, upload-dropzone, upload-progress, video-card
  lib/
    env.ts  config.ts
    auth.ts  auth-client.ts  session.ts
    db/index.ts  db/schema.ts
    telegram.ts        # sendDocument, getFile, downloadFile, TelegramError (with retryAfter)
    videos.ts          # upload / complete / download logic
    range.ts           # Range parsing and byte-to-chunk mapping
tests/
  upload.test.ts  download.test.ts  helpers/
scripts/check-telegram.ts
drizzle/  drizzle.config.ts  .env.example  README.md
```

## 12. Out of scope (don't build now)

Email verification, password reset, OAuth, in-browser playback, thumbnails, transcoding, search, comments and likes, editing or deleting videos, moderation, resuming an upload after a page reload, multiple bots, and cleanup of abandoned `uploading` rows. List them in the README as next steps.

## 13. How to work

1. Restate your plan in at most 10 lines, including assumptions, then start without waiting for approval.
2. Work in phases and verify each one before moving on:
   scaffold → env + schema + migrations → auth + pages → Telegram client + `telegram:check` → upload API → download API → UI polish → tests → README.
   Scaffold with `create-next-app@latest` non-interactively in this folder. It tolerates `docs/`. If it refuses because of other files (such as `.claude/` or `.vscode/`), scaffold into a temporary subfolder and move everything up.
3. Run the type checker after each phase, and fix errors before continuing.
4. Run `git init` and commit locally at the end of each phase. Don't push and don't add remotes.
5. Keep dependencies minimal and build nothing beyond this spec.

## 14. README contents

1. **Telegram setup:**
   1. Create a bot with @BotFather.
   2. Create a private group, add the bot and make it an admin.
   3. Send `/start@<your_bot_username>` in the group.
   4. Run `npm run telegram:check` to find and verify the chat id.
2. **Database:** create a Neon database (via the Vercel Marketplace or neon.tech), set `DATABASE_URL`, then run `npm run db:migrate`.
3. **Run locally:** `cp .env.example .env.local`, fill it in, `npm run dev`.
4. **Deploy:**
   1. Push to GitHub and import the repo into Vercel. Fluid compute is on by default for new projects; keep it on.
   2. Connect Neon and add the env vars, with `BETTER_AUTH_URL` set to the production URL.
   3. Run migrations against the production database, then deploy.
   4. Preview deployments need their origin trusted (derive it from `VERCEL_URL`), or sign-in fails there.
5. **Limits and risks, in plain words:**
   - The limits from section 2.
   - Telegram can restrict bots used as bulk storage and offers no guarantee, so keep originals of anything important elsewhere.
   - Vercel Hobby includes 100 GB/month of Fast Data Transfer, and every download flows through your functions.
   - Vercel's Acceptable Use Policy forbids proxying and hosting media for hot-linking, so keep downloads behind sign-in.
   - Optional tuning: Vercel has a 20 MiB request-body public beta. With it enabled, `UPLOAD_CHUNK_MB=16` sends 4× fewer Telegram messages.

## 15. Definition of done

- [ ] `npm run lint`, `npm run typecheck`, `npm test` (2 passing) and `npm run build` all succeed. Include the tail of each output in your final report.
- [ ] Signed-out visitors are redirected away from `/upload` and `/videos/*`, and API routes answer 401 without a session.
- [ ] The bot token isn't in the client bundle: searching `.next/static` for the token's prefix finds nothing.
- [ ] If real credentials are in `.env.local`: `npm run telegram:check` passes. Then sign up, upload a video of 10 MB or more, download it as a second user, and confirm the `sha256sum` values match. If credentials aren't there, say so plainly; don't claim this was verified.
- [ ] Final report: what was built, how to run it, verification results and known limitations.

## 16. References

- Vercel Functions limits: https://vercel.com/docs/functions/limitations
- Vercel function duration: https://vercel.com/docs/functions/configuring-functions/duration
- Vercel Acceptable Use Policy: https://vercel.com/legal/acceptable-use-policy
- Telegram Bot FAQ (rate and file limits): https://core.telegram.org/bots/faq
- Telegram Bot API: https://core.telegram.org/bots/api
