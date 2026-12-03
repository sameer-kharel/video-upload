import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { DELETE as deleteVideo } from "@/app/api/videos/[id]/route";
import { GET as downloadVideo } from "@/app/api/videos/[id]/download/route";
import { GET as getSharedPhoto } from "@/app/api/s/[code]/photos/[id]/route";
import { DELETE as turnLinkOff, POST as turnLinkOn } from "@/app/api/workspaces/[id]/public-link/route";
import { videoChunks, videos } from "@/lib/db/schema";
import { getSessionUser } from "@/lib/session";
import { getSharedGallery } from "@/lib/videos";
import { addMember, createWorkspace } from "@/lib/workspaces";
import { MiB, TEST_BOT_TOKEN, TEST_CHAT_ID } from "./helpers/constants";
import { createTestDb, insertUser } from "./helpers/db";
import { createFakeTelegram } from "./helpers/fake-telegram";

// Only the outside world is faked: the database (in-memory Postgres), Telegram
// (at the fetch boundary) and the session lookup. The route handler, Range
// handling, the Telegram client and all SQL are the real thing.
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("@/lib/db", () => ({ getDb: () => state.db }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
// `after()` needs a live Next.js request; here its tasks are collected and run by the test.
const afterTasks = vi.hoisted(() => [] as (() => unknown)[]);
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: () => unknown) => void afterTasks.push(task),
}));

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

it("streams files to workspace members only, shares photos by public link, and lets the uploader delete", async () => {
  // Seed a ready video directly: its chunks in "Telegram", its rows in the database.
  // The uploader shares a workspace with one friend; a third user is not in it.
  const uploader = await insertUser(testDb.db, "Uploader");
  const friend = await insertUser(testDb.db, "Friend");
  const stranger = await insertUser(testDb.db, "Stranger");
  const { id: workspaceId } = await createWorkspace(uploader.id, { name: "Friends" });
  await addMember(uploader.id, workspaceId, { identifier: `@${friend.username}` });
  const original = new Uint8Array(randomBytes(2.5 * MiB));
  const chunkSize = MiB;
  const totalChunks = Math.ceil(original.byteLength / chunkSize);
  const [video] = await testDb.db
    .insert(videos)
    .values({
      userId: uploader.id,
      workspaceId,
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

  // The friend (a member, not the uploader) downloads the whole file.
  vi.mocked(getSessionUser).mockResolvedValue(friend);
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

  // Someone outside the workspace gets "not found", as if the file didn't exist.
  vi.mocked(getSessionUser).mockResolvedValue(stranger);
  expect((await download()).status).toBe(404);

  // Without a session: 401, and nothing is streamed.
  vi.mocked(getSessionUser).mockResolvedValue(null);
  const anonymous = await download();
  expect(anonymous.status).toBe(401);

  // Public photo link: the owner turns it on, and then anyone with it (no account)
  // sees the workspace's photos, and only its photos.
  const photoBytes = new Uint8Array(randomBytes(300 * 1024));
  const [photo] = await testDb.db
    .insert(videos)
    .values({
      userId: friend.id,
      workspaceId,
      title: "Beach",
      fileName: "beach.jpg",
      mimeType: "image/jpeg",
      sizeBytes: photoBytes.byteLength,
      chunkSize,
      totalChunks: 1,
      status: "ready",
      thumbnail: "data:image/webp;base64,UklGRg==",
      completedAt: new Date(),
    })
    .returning();
  const photoFileId = telegram.storeFile(photoBytes);
  await testDb.db.insert(videoChunks).values({
    videoId: photo.id,
    chunkIndex: 0,
    sizeBytes: photoBytes.byteLength,
    sha256: sha256(photoBytes),
    tgChatId: TEST_CHAT_ID,
    tgMessageId: 100,
    tgFileId: photoFileId,
    tgFileUniqueId: `unique-${photoFileId}`,
  });

  const linkRequest = (method: "POST" | "DELETE", body?: unknown) =>
    (method === "POST" ? turnLinkOn : turnLinkOff)(
      new Request(`http://localhost/api/workspaces/${workspaceId}/public-link`, {
        method,
        body: body ? JSON.stringify(body) : undefined,
      }),
      { params: Promise.resolve({ id: workspaceId }) },
    );
  const shared = (code: string, id: string, query = "") =>
    getSharedPhoto(new Request(`http://localhost/api/s/${code}/photos/${id}${query}`), {
      params: Promise.resolve({ code, id }),
    });

  vi.mocked(getSessionUser).mockResolvedValue(friend); // a member, not the owner
  expect((await linkRequest("POST")).status).toBe(403);
  vi.mocked(getSessionUser).mockResolvedValue(uploader); // the owner
  const on = await linkRequest("POST");
  expect(on.status).toBe(200);
  const { code } = (await on.json()) as { code: string };
  expect(code).toMatch(/^[A-Za-z0-9_-]{24}$/);

  vi.mocked(getSessionUser).mockResolvedValue(null); // anyone with the link
  const gallery = await getSharedGallery(code);
  expect(gallery?.workspace.name).toBe("Friends");
  expect(gallery?.photos.map((p) => p.id)).toEqual([photo.id]); // the video isn't listed
  const viewed = await shared(code, photo.id);
  expect(viewed.status).toBe(200);
  expect(viewed.headers.get("content-type")).toBe("image/jpeg");
  expect(viewed.headers.get("content-disposition")).toMatch(/^inline;/);
  expect(viewed.headers.get("cross-origin-resource-policy")).toBe("same-origin");
  expect(viewed.headers.get("x-content-type-options")).toBe("nosniff");
  expect(sha256(new Uint8Array(await viewed.arrayBuffer()))).toBe(sha256(photoBytes));
  const saved = await shared(code, photo.id, "?download=1");
  expect(saved.headers.get("content-disposition")).toMatch(/^attachment;/);
  await saved.arrayBuffer();
  const [photoRow] = await testDb.db.select().from(videos).where(eq(videos.id, photo.id));
  expect(photoRow.downloadCount).toBe(1);
  expect((await shared(code, video.id)).status).toBe(404); // videos stay private
  expect((await shared("wrong-code-0123456789", photo.id)).status).toBe(404);

  // A new link replaces the old one; turning it off ends it.
  vi.mocked(getSessionUser).mockResolvedValue(uploader);
  const { code: newCode } = (await (await linkRequest("POST", { reset: true })).json()) as { code: string };
  expect(newCode).not.toBe(code);
  expect((await shared(code, photo.id)).status).toBe(404);
  expect((await shared(newCode, photo.id)).status).toBe(200);
  expect((await linkRequest("DELETE")).status).toBe(200);
  expect((await shared(newCode, photo.id)).status).toBe(404);
  expect(await getSharedGallery(newCode)).toBeNull();
  vi.mocked(getSessionUser).mockResolvedValue(null);

  // Deleting: only the uploader (or the workspace owner) may; other members get 403.
  const remove = () =>
    deleteVideo(new Request(`http://localhost/api/videos/${video.id}`, { method: "DELETE" }), {
      params: Promise.resolve({ id: video.id }),
    });
  expect((await remove()).status).toBe(401);
  vi.mocked(getSessionUser).mockResolvedValue(friend);
  expect((await remove()).status).toBe(403);
  vi.mocked(getSessionUser).mockResolvedValue(stranger);
  expect((await remove()).status).toBe(404);
  expect(afterTasks).toHaveLength(0);

  vi.mocked(getSessionUser).mockResolvedValue(uploader);
  const deleted = await remove();
  expect(deleted.status).toBe(200);
  expect(await deleted.json()).toEqual({ deleted: true, workspaceId });
  // The rows are gone (pieces cascade), so even members now get "not found"...
  expect(await testDb.db.select().from(videoChunks).where(eq(videoChunks.videoId, video.id))).toHaveLength(0);
  vi.mocked(getSessionUser).mockResolvedValue(friend);
  expect((await download()).status).toBe(404);
  // ...and after responding, the stored pieces are removed from storage.
  expect(afterTasks).toHaveLength(1);
  await afterTasks[0]();
  expect(telegram.deletedMessages).toEqual(
    Array.from({ length: totalChunks }, (_, index) => ({ chatId: TEST_CHAT_ID, messageId: index + 1 })),
  );
});
