import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { GET as downloadVideo } from "@/app/api/videos/[id]/download/route";
import { videoChunks, videos } from "@/lib/db/schema";
import { getSessionUser } from "@/lib/session";
import { MiB, TEST_BOT_TOKEN, TEST_CHAT_ID } from "./helpers/constants";
import { createTestDb, insertUser } from "./helpers/db";
import { createFakeTelegram } from "./helpers/fake-telegram";

// Only the outside world is faked: the database (in-memory Postgres), Telegram
// (at the fetch boundary) and the session lookup. The route handler, Range
// handling, the Telegram client and all SQL are the real thing.
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("@/lib/db", () => ({ getDb: () => state.db }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));

const telegram = createFakeTelegram(TEST_BOT_TOKEN);
let testDb: Awaited<ReturnType<typeof createTestDb>>;

beforeAll(async () => {
  testDb = await createTestDb();
  state.db = testDb.db;
  vi.stubGlobal("fetch", telegram.fetch);
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await testDb.close();
});

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

it("streams the original video back", async () => {
  // Seed a ready video directly: its chunks in "Telegram", its rows in the database.
  const uploader = await insertUser(testDb.db, "Uploader");
  const original = new Uint8Array(randomBytes(2.5 * MiB));
  const chunkSize = MiB;
  const totalChunks = Math.ceil(original.byteLength / chunkSize);
  const [video] = await testDb.db
    .insert(videos)
    .values({
      userId: uploader.id,
      title: "Holiday",
      fileName: "holiday.mp4",
      mimeType: "video/mp4",
      sizeBytes: original.byteLength,
      chunkSize,
      totalChunks,
      status: "ready",
      completedAt: new Date(),
    })
    .returning();
  for (let index = 0; index < totalChunks; index++) {
    const part = original.slice(index * chunkSize, (index + 1) * chunkSize);
    const fileId = telegram.storeFile(part);
    await testDb.db.insert(videoChunks).values({
      videoId: video.id,
      chunkIndex: index,
      sizeBytes: part.byteLength,
      sha256: sha256(part),
      tgChatId: TEST_CHAT_ID,
      tgMessageId: index + 1,
      tgFileId: fileId,
      tgFileUniqueId: `unique-${fileId}`,
    });
  }

  const download = (headers: Record<string, string> = {}) =>
    downloadVideo(new Request(`http://localhost/api/videos/${video.id}/download`, { headers }), {
      params: Promise.resolve({ id: video.id }),
    });

  // A signed-in user (not the uploader) downloads the whole file.
  vi.mocked(getSessionUser).mockResolvedValue(await insertUser(testDb.db, "Downloader"));
  const full = await download();
  expect(full.status).toBe(200);
  expect(full.headers.get("content-type")).toBe("video/mp4");
  expect(full.headers.get("content-length")).toBe(String(original.byteLength));
  expect(full.headers.get("content-disposition")).toBe(
    "attachment; filename=\"holiday.mp4\"; filename*=UTF-8''holiday.mp4",
  );
  expect(sha256(new Uint8Array(await full.arrayBuffer()))).toBe(sha256(original));

  // A Range request that crosses the boundary between chunk 0 and chunk 1.
  const start = MiB - 576;
  const end = MiB + 1423; // inclusive → 2,000 bytes
  const partial = await download({ range: `bytes=${start}-${end}` });
  expect(partial.status).toBe(206);
  expect(partial.headers.get("content-range")).toBe(`bytes ${start}-${end}/${original.byteLength}`);
  expect(partial.headers.get("content-length")).toBe("2000");
  expect(Buffer.from(await partial.arrayBuffer()).equals(Buffer.from(original.subarray(start, end + 1)))).toBe(true);

  // Only the full download counts as a download.
  const [row] = await testDb.db.select().from(videos).where(eq(videos.id, video.id));
  expect(row.downloadCount).toBe(1);

  // Without a session: 401, and nothing is streamed.
  vi.mocked(getSessionUser).mockResolvedValue(null);
  const anonymous = await download();
  expect(anonymous.status).toBe(401);
});
