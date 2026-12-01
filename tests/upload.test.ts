import { createHash, randomBytes } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { PUT as putChunk } from "@/app/api/uploads/[id]/chunks/[index]/route";
import { POST as completeUpload } from "@/app/api/uploads/[id]/complete/route";
import { POST as startUpload } from "@/app/api/uploads/route";
import { videoChunks, videos } from "@/lib/db/schema";
import { getSessionUser } from "@/lib/session";
import { createWorkspace } from "@/lib/workspaces";
import { MiB, TEST_BOT_TOKEN, TEST_CHAT_ID } from "./helpers/constants";
import { createTestDb, insertUser } from "./helpers/db";
import { createFakeTelegram } from "./helpers/fake-telegram";

// Only the outside world is faked: the database (in-memory Postgres), Telegram
// (at the fetch boundary) and the session lookup. Route handlers, the Telegram
// client and all SQL are the real thing.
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

it("uploads a file into a workspace in parts (members only)", async () => {
  const uploader = await insertUser(testDb.db);
  const { id: workspaceId } = await createWorkspace(uploader.id, { name: "Friends" });
  vi.mocked(getSessionUser).mockResolvedValue(uploader);

  // 2.5 MB with 1 MB chunks → 3 chunks, the last one partial.
  const original = new Uint8Array(randomBytes(2.5 * MiB));

  // 1. Start the upload, into the uploader's workspace.
  const start = (body: Record<string, unknown>) =>
    startUpload(
      new Request("http://localhost/api/uploads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  const details = { title: "Holiday", fileName: "holiday.mp4", mimeType: "video/mp4", sizeBytes: original.byteLength };

  // Someone who isn't a member can't upload into the workspace.
  vi.mocked(getSessionUser).mockResolvedValueOnce(await insertUser(testDb.db, "Outsider"));
  expect((await start({ ...details, workspaceId })).status).toBe(404);

  const started = await start({ ...details, workspaceId });
  expect(started.status).toBe(201);
  const { videoId, chunkSize, totalChunks } = (await started.json()) as {
    videoId: string;
    chunkSize: number;
    totalChunks: number;
  };
  expect(chunkSize).toBe(MiB);
  expect(totalChunks).toBe(3);

  // 2. Send each chunk. Telegram rate-limits the first attempt at chunk index 1.
  const sendChunk = (index: number) =>
    putChunk(
      new Request(`http://localhost/api/uploads/${videoId}/chunks/${index}`, {
        method: "PUT",
        headers: { "content-type": "application/octet-stream" },
        body: original.slice(index * chunkSize, (index + 1) * chunkSize),
      }),
      { params: Promise.resolve({ id: videoId, index: String(index) }) },
    );

  for (let index = 0; index < totalChunks; index++) {
    if (index === 1) {
      telegram.rateLimitNextSend(1);
      const limited = await sendChunk(index);
      expect(limited.status).toBe(429);
      expect(limited.headers.get("retry-after")).toBe("1");
      expect(await limited.json()).toMatchObject({ retryAfter: 1 });
    }
    const response = await sendChunk(index); // the browser retries after waiting
    expect(response.status).toBe(200);
  }

  // 3. Finish.
  const completed = await completeUpload(
    new Request(`http://localhost/api/uploads/${videoId}/complete`, { method: "POST" }),
    { params: Promise.resolve({ id: videoId }) },
  );
  expect(completed.status).toBe(200);

  // Telegram got exactly 3 documents, for the configured group, in order...
  expect(telegram.sentDocuments).toHaveLength(3);
  expect(telegram.sentDocuments.map((doc) => doc.chatId)).toEqual([TEST_CHAT_ID, TEST_CHAT_ID, TEST_CHAT_ID]);
  expect(telegram.sentDocuments.map((doc) => doc.fileName)).toEqual([
    `${videoId}.part00000`,
    `${videoId}.part00001`,
    `${videoId}.part00002`,
  ]);
  // ...and together they are byte-for-byte the original video.
  const stored = Buffer.concat(telegram.sentDocuments.map((doc) => doc.bytes));
  expect(sha256(stored)).toBe(sha256(original));

  // The database knows where every chunk lives, and the video is ready.
  const chunkRows = await testDb.db
    .select()
    .from(videoChunks)
    .where(eq(videoChunks.videoId, videoId))
    .orderBy(asc(videoChunks.chunkIndex));
  expect(chunkRows.map((row) => row.chunkIndex)).toEqual([0, 1, 2]);
  expect(chunkRows.map((row) => row.tgFileId)).toEqual(telegram.sentDocuments.map((doc) => doc.fileId));
  expect(chunkRows.every((row) => row.tgChatId === TEST_CHAT_ID)).toBe(true);

  const [video] = await testDb.db.select().from(videos).where(eq(videos.id, videoId));
  expect(video.status).toBe("ready");
  expect(video.sizeBytes).toBe(original.byteLength);
  expect(video.userId).toBe(uploader.id);
  expect(video.workspaceId).toBe(workspaceId);
});
