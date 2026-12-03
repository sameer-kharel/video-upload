import "server-only";
import { createHash } from "node:crypto";
import { and, asc, desc, eq, like, notLike, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { VIDEOS_PER_PAGE } from "@/lib/config";
import { getDb } from "@/lib/db";
import { user, videoChunks, videos, workspaceMembers, workspaces, type Video } from "@/lib/db/schema";
import { getTelegramEnv, getUploadLimits } from "@/lib/env";
import { HttpError, isUuid } from "@/lib/errors";
import type { ByteRange } from "@/lib/range";
import { createTelegramClient, type TelegramClient } from "@/lib/telegram";
import { resolveMimeType } from "@/lib/file-types";
import { requireWorkspace, SHARE_CODE_PATTERN } from "@/lib/workspaces";

let telegram: TelegramClient | undefined;

function getTelegram(): TelegramClient {
  telegram ??= createTelegramClient({ token: getTelegramEnv().TELEGRAM_BOT_TOKEN });
  return telegram;
}

function sha256(data: Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

/* ------------------------------------------------------------------ */
/* Uploading                                                          */
/* ------------------------------------------------------------------ */

const newUploadSchema = z.object({
  title: z
    .string({ error: "Add a title." })
    .trim()
    .min(1, { error: "Add a title." })
    .max(120, { error: "Keep the title under 120 characters." }),
  description: z
    .string()
    .trim()
    .max(2000, { error: "Keep the description under 2,000 characters." })
    .nullish(),
  fileName: z
    .string({ error: "The file name is missing." })
    .trim()
    .min(1, { error: "The file name is missing." })
    .max(255, { error: "The file name is too long." }),
  mimeType: z.string().max(255).nullish(),
  workspaceId: z.string({ error: "Choose a workspace." }),
  // Preview made in the browser: a small WebP/JPEG/PNG data URL.
  thumbnail: z
    .string()
    .max(250_000)
    .regex(/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/)
    .nullish()
    .catch(null),
  durationSeconds: z.number().int().min(0).max(10 * 24 * 3600).nullish().catch(null),
  sizeBytes: z
    .number({ error: "The file size is missing." })
    .int({ error: "The file size isn't valid." })
    .positive({ error: "That file is empty." }),
});

/** Step 1: create the file's row (any file type) and tell the browser how to split it. */
export async function createUpload(userId: string, input: unknown) {
  const parsed = newUploadSchema.safeParse(input);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? "Those upload details aren't valid.");
  }
  const { title, description, fileName, mimeType, sizeBytes, workspaceId, thumbnail, durationSeconds } = parsed.data;
  // You can only upload into workspaces you're a member of.
  await requireWorkspace(userId, workspaceId);
  const { maxUploadBytes, maxUploadMb, chunkSize } = getUploadLimits();
  if (sizeBytes > maxUploadBytes) {
    throw new HttpError(413, `Files can be at most ${maxUploadMb} MB.`);
  }

  const totalChunks = Math.ceil(sizeBytes / chunkSize);
  const [created] = await getDb()
    .insert(videos)
    .values({
      userId,
      workspaceId,
      title,
      description: description || null,
      fileName,
      mimeType: resolveMimeType(fileName, mimeType),
      sizeBytes,
      thumbnail: thumbnail ?? null,
      durationSeconds: durationSeconds ?? null,
      chunkSize,
      totalChunks,
    })
    .returning({ id: videos.id });

  return { videoId: created.id, chunkSize, totalChunks };
}

/** Every chunk is `chunkSize` bytes except the last, which holds the remainder. */
export function expectedChunkSize(
  video: Pick<Video, "sizeBytes" | "chunkSize" | "totalChunks">,
  index: number,
): number {
  return index === video.totalChunks - 1
    ? video.sizeBytes - video.chunkSize * (video.totalChunks - 1)
    : video.chunkSize;
}

async function getOwnedVideo(userId: string, videoId: string): Promise<Video> {
  if (!isUuid(videoId)) throw new HttpError(404, "Upload not found.");
  const [video] = await getDb().select().from(videos).where(eq(videos.id, videoId)).limit(1);
  if (!video) throw new HttpError(404, "Upload not found.");
  if (video.userId !== userId) throw new HttpError(403, "This upload belongs to someone else.");
  return video;
}

/** Step 2a: check that chunk `index` may be uploaded, before reading its body. */
export async function prepareChunk(userId: string, videoId: string, index: number) {
  const video = await getOwnedVideo(userId, videoId);
  if (video.status !== "uploading") throw new HttpError(409, "This upload is already finished.");
  if (!Number.isInteger(index) || index < 0 || index >= video.totalChunks) {
    throw new HttpError(
      400,
      `Chunk ${index} is out of range: this upload has ${video.totalChunks} chunks.`,
    );
  }
  return { video, expectedSize: expectedChunkSize(video, index) };
}

/** Step 2b: send one chunk to the Telegram group and record where it went. Safe to repeat. */
export async function storeChunk(video: Video, index: number, data: ArrayBuffer) {
  const expected = expectedChunkSize(video, index);
  if (data.byteLength !== expected) {
    throw new HttpError(
      400,
      `Chunk ${index} should be ${expected} bytes, but ${data.byteLength} arrived.`,
    );
  }

  const { TELEGRAM_CHAT_ID } = getTelegramEnv();
  const digest = sha256(new Uint8Array(data));
  const stored = await getTelegram().sendDocument({
    chatId: TELEGRAM_CHAT_ID,
    data,
    fileName: `${video.id}.part${String(index).padStart(5, "0")}`,
    caption: `${video.id} ${index + 1}/${video.totalChunks}`,
  });

  const values = {
    sizeBytes: data.byteLength,
    sha256: digest,
    tgChatId: TELEGRAM_CHAT_ID,
    tgMessageId: stored.messageId,
    tgFileId: stored.fileId,
    tgFileUniqueId: stored.fileUniqueId,
  };
  await getDb()
    .insert(videoChunks)
    .values({ videoId: video.id, chunkIndex: index, ...values })
    .onConflictDoUpdate({
      target: [videoChunks.videoId, videoChunks.chunkIndex],
      set: { ...values, createdAt: new Date() },
    });

  return { index, sizeBytes: data.byteLength };
}

/** Step 3: mark the video ready once every chunk is stored. Calling it again is harmless. */
export async function completeUpload(userId: string, videoId: string) {
  const video = await getOwnedVideo(userId, videoId);
  if (video.status === "ready") return { videoId: video.id, status: "ready" as const };
  if (video.status !== "uploading") throw new HttpError(409, "This upload can't be completed.");

  const stored = await getDb()
    .select({ index: videoChunks.chunkIndex, sizeBytes: videoChunks.sizeBytes })
    .from(videoChunks)
    .where(eq(videoChunks.videoId, videoId));

  const present = new Set(stored.map((chunk) => chunk.index));
  const missing: number[] = [];
  for (let i = 0; i < video.totalChunks && missing.length < 50; i++) {
    if (!present.has(i)) missing.push(i);
  }
  if (missing.length > 0) {
    throw new HttpError(400, `The upload isn't finished: chunk ${missing[0]} hasn't arrived.`, {
      missing,
    });
  }
  const total = stored.reduce((sum, chunk) => sum + chunk.sizeBytes, 0);
  if (total !== video.sizeBytes) {
    throw new HttpError(400, "The stored chunks don't add up to the file size.");
  }

  await getDb()
    .update(videos)
    .set({ status: "ready", completedAt: new Date() })
    .where(and(eq(videos.id, videoId), eq(videos.status, "uploading")));

  return { videoId: video.id, status: "ready" as const };
}

/* ------------------------------------------------------------------ */
/* Browsing                                                           */
/* ------------------------------------------------------------------ */

export type VideoListItem = {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  chunkSize: number;
  downloadCount: number;
  createdAt: Date;
  uploaderName: string;
  workspaceId: string;
  workspaceName: string;
  hasThumbnail: boolean;
  durationSeconds: number | null;
};

export type FileFilter = "all" | "video" | "image" | "audio" | "other";

function filterCondition(filter: FileFilter): SQL | undefined {
  switch (filter) {
    case "video":
      return like(videos.mimeType, "video/%");
    case "image":
      return like(videos.mimeType, "image/%");
    case "audio":
      return like(videos.mimeType, "audio/%");
    case "other":
      return and(
        notLike(videos.mimeType, "video/%"),
        notLike(videos.mimeType, "image/%"),
        notLike(videos.mimeType, "audio/%"),
      );
    default:
      return undefined;
  }
}

const listColumns = {
  id: videos.id,
  title: videos.title,
  fileName: videos.fileName,
  mimeType: videos.mimeType,
  sizeBytes: videos.sizeBytes,
  chunkSize: videos.chunkSize,
  downloadCount: videos.downloadCount,
  createdAt: videos.createdAt,
  uploaderName: user.name,
  workspaceId: videos.workspaceId,
  workspaceName: workspaces.name,
  // Only whether there is a preview: the image itself is served by /api/videos/:id/thumbnail.
  hasThumbnail: sql<boolean>`(${videos.thumbnail} is not null)`,
  durationSeconds: videos.durationSeconds,
};

/** Files in one workspace, newest first. The caller has already checked membership. */
export async function listWorkspaceFiles(
  workspaceId: string,
  page: number,
  filter: FileFilter = "all",
): Promise<{ items: VideoListItem[]; hasMore: boolean }> {
  const rows = await getDb()
    .select(listColumns)
    .from(videos)
    .innerJoin(user, eq(videos.userId, user.id))
    .innerJoin(workspaces, eq(videos.workspaceId, workspaces.id))
    .where(and(eq(videos.workspaceId, workspaceId), eq(videos.status, "ready"), filterCondition(filter)))
    .orderBy(desc(videos.createdAt))
    .limit(VIDEOS_PER_PAGE + 1)
    .offset((page - 1) * VIDEOS_PER_PAGE);
  return { items: rows.slice(0, VIDEOS_PER_PAGE), hasMore: rows.length > VIDEOS_PER_PAGE };
}

/** Number of ready photos in a workspace (what a public link would show). */
export async function countPhotos(workspaceId: string): Promise<number> {
  const [row] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(videos)
    .where(and(eq(videos.workspaceId, workspaceId), eq(videos.status, "ready"), like(videos.mimeType, "image/%")));
  return row?.n ?? 0;
}

/** The newest files across every workspace the user belongs to. */
export async function listRecentFiles(userId: string, limit = 6): Promise<VideoListItem[]> {
  return getDb()
    .select(listColumns)
    .from(videos)
    .innerJoin(user, eq(videos.userId, user.id))
    .innerJoin(workspaces, eq(videos.workspaceId, workspaces.id))
    .innerJoin(
      workspaceMembers,
      and(eq(workspaceMembers.workspaceId, videos.workspaceId), eq(workspaceMembers.userId, userId)),
    )
    .where(eq(videos.status, "ready"))
    .orderBy(desc(videos.createdAt))
    .limit(limit);
}

/** A file's details, only if `userId` is a member of the file's workspace. */
export async function getVideoDetail(videoId: string, userId: string) {
  if (!isUuid(videoId)) return null;
  const [row] = await getDb()
    .select({
      id: videos.id,
      title: videos.title,
      description: videos.description,
      fileName: videos.fileName,
      mimeType: videos.mimeType,
      sizeBytes: videos.sizeBytes,
      chunkSize: videos.chunkSize,
      downloadCount: videos.downloadCount,
      createdAt: videos.createdAt,
      uploaderId: videos.userId,
      uploaderName: user.name,
      workspaceId: videos.workspaceId,
      workspaceName: workspaces.name,
      workspaceIsPersonal: workspaces.isPersonal,
      workspaceOwnerId: workspaces.ownerId,
      workspaceHasPublicLink: sql<boolean>`(${workspaces.publicLinkCode} is not null)`,
      hasThumbnail: sql<boolean>`(${videos.thumbnail} is not null)`,
      durationSeconds: videos.durationSeconds,
    })
    .from(videos)
    .innerJoin(user, eq(videos.userId, user.id))
    .innerJoin(workspaces, eq(videos.workspaceId, workspaces.id))
    .innerJoin(
      workspaceMembers,
      and(eq(workspaceMembers.workspaceId, videos.workspaceId), eq(workspaceMembers.userId, userId)),
    )
    .where(and(eq(videos.id, videoId), eq(videos.status, "ready")))
    .limit(1);
  return row ?? null;
}

/**
 * Deletes a file. Allowed for the person who uploaded it and for the workspace
 * owner. Returns where its pieces were stored, so they can be removed from storage.
 */
export async function deleteFile(videoId: string, userId: string) {
  if (!isUuid(videoId)) throw new HttpError(404, "File not found.");
  const db = getDb();
  const [found] = await db
    .select({ uploaderId: videos.userId, workspaceId: videos.workspaceId, ownerId: workspaces.ownerId })
    .from(videos)
    .innerJoin(workspaces, eq(workspaces.id, videos.workspaceId))
    .innerJoin(
      workspaceMembers,
      and(eq(workspaceMembers.workspaceId, videos.workspaceId), eq(workspaceMembers.userId, userId)),
    )
    .where(eq(videos.id, videoId))
    .limit(1);
  if (!found) throw new HttpError(404, "File not found.");
  if (found.uploaderId !== userId && found.ownerId !== userId) {
    throw new HttpError(403, "Only the person who uploaded this file, or the workspace owner, can delete it.");
  }
  const parts = await db
    .select({ chatId: videoChunks.tgChatId, messageId: videoChunks.tgMessageId })
    .from(videoChunks)
    .where(eq(videoChunks.videoId, videoId));
  await db.delete(videos).where(eq(videos.id, videoId)); // its pieces' rows go with it (cascade)
  return { workspaceId: found.workspaceId, parts };
}

/** Removes a deleted file's pieces from the storage group. Best effort: failures are only logged. */
export async function removeStoredParts(parts: { chatId: string; messageId: number }[]) {
  const byChat = new Map<string, number[]>();
  for (const part of parts) byChat.set(part.chatId, [...(byChat.get(part.chatId) ?? []), part.messageId]);
  for (const [chatId, ids] of byChat) {
    for (let i = 0; i < ids.length; i += 100) {
      try {
        await getTelegram().deleteMessages(chatId, ids.slice(i, i + 100));
      } catch (error) {
        console.error("Couldn't remove stored pieces:", error instanceof Error ? error.message : error);
      }
    }
  }
}

/** A file's preview image (data URL), only for members of its workspace. */
export async function getThumbnail(videoId: string, userId: string): Promise<string | null> {
  if (!isUuid(videoId)) return null;
  const [row] = await getDb()
    .select({ thumbnail: videos.thumbnail })
    .from(videos)
    .innerJoin(
      workspaceMembers,
      and(eq(workspaceMembers.workspaceId, videos.workspaceId), eq(workspaceMembers.userId, userId)),
    )
    .where(eq(videos.id, videoId))
    .limit(1);
  return row?.thumbnail ?? null;
}

/* ------------------------------------------------------------------ */
/* Downloading                                                        */
/* ------------------------------------------------------------------ */

type ChunkRef = { index: number; sizeBytes: number; sha256: string; fileId: string };

/** The file and its pieces, only if `userId` is a member of the file's workspace (else 404). */
export async function getDownloadableVideo(videoId: string, userId: string) {
  if (!isUuid(videoId)) throw new HttpError(404, "File not found.");
  const db = getDb();
  const [found] = await db
    .select({ video: videos })
    .from(videos)
    .innerJoin(
      workspaceMembers,
      and(eq(workspaceMembers.workspaceId, videos.workspaceId), eq(workspaceMembers.userId, userId)),
    )
    .where(and(eq(videos.id, videoId), eq(videos.status, "ready")))
    .limit(1);
  // Not a member looks exactly like "doesn't exist": no hint that the file is there.
  if (!found) throw new HttpError(404, "File not found.");
  return { video: found.video, chunks: await loadChunks(found.video) };
}

/** Where each piece of a ready file is stored, in order. */
async function loadChunks(video: Video): Promise<ChunkRef[]> {
  const chunks: ChunkRef[] = await getDb()
    .select({
      index: videoChunks.chunkIndex,
      sizeBytes: videoChunks.sizeBytes,
      sha256: videoChunks.sha256,
      fileId: videoChunks.tgFileId,
    })
    .from(videoChunks)
    .where(eq(videoChunks.videoId, video.id))
    .orderBy(asc(videoChunks.chunkIndex));

  if (chunks.length !== video.totalChunks) {
    throw new Error(`Video ${video.id} is marked ready but has ${chunks.length}/${video.totalChunks} chunks`);
  }
  return chunks;
}

/* ------------------------------------------------------------------ */
/* Public photo link (/s/<code>)                                      */
/* ------------------------------------------------------------------ */
// Anyone with a workspace's public link sees its photos, and nothing else:
// no videos, audio or documents, no descriptions, no uploader names.

/** Photo formats every browser can show. Others (HEIC, TIFF, SVG…) can only be downloaded. */
export const VIEWABLE_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp", "image/avif", "image/bmp"]);

/** The public page lists at most this many photos (newest first). */
export const MAX_SHARED_PHOTOS = 500;

export type SharedPhoto = {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: Date;
  hasThumbnail: boolean;
  /** Whether the browser can show the original (otherwise: thumbnail and download only). */
  viewable: boolean;
};

const isPhoto = like(videos.mimeType, "image/%");

/** Conditions that make a workspace reachable with this code: the link is on, and it isn't a Personal workspace. */
const sharedWith = (code: string) => and(eq(workspaces.publicLinkCode, code), eq(workspaces.isPersonal, false));

/** What the public page shows, or null if the link is off, replaced or never existed. */
export async function getSharedGallery(code: string) {
  if (!SHARE_CODE_PATTERN.test(code)) return null;
  const db = getDb();
  const [workspace] = await db
    .select({ id: workspaces.id, name: workspaces.name, ownerName: user.name })
    .from(workspaces)
    .innerJoin(user, eq(user.id, workspaces.ownerId))
    .where(sharedWith(code))
    .limit(1);
  if (!workspace) return null;

  const rows = await db
    .select({
      id: videos.id,
      title: videos.title,
      fileName: videos.fileName,
      mimeType: videos.mimeType,
      sizeBytes: videos.sizeBytes,
      createdAt: videos.createdAt,
      hasThumbnail: sql<boolean>`(${videos.thumbnail} is not null)`,
    })
    .from(videos)
    .where(and(eq(videos.workspaceId, workspace.id), eq(videos.status, "ready"), isPhoto))
    .orderBy(desc(videos.createdAt))
    .limit(MAX_SHARED_PHOTOS + 1);

  const photos: SharedPhoto[] = rows.slice(0, MAX_SHARED_PHOTOS).map((row) => ({
    ...row,
    hasThumbnail: Boolean(row.hasThumbnail),
    viewable: VIEWABLE_IMAGE_TYPES.has(row.mimeType),
  }));
  return { workspace, photos, truncated: rows.length > MAX_SHARED_PHOTOS };
}

/** A photo and its pieces, if it's in the workspace this public link shares (else 404). */
export async function getSharedPhoto(code: string, photoId: string) {
  if (!SHARE_CODE_PATTERN.test(code) || !isUuid(photoId)) throw new HttpError(404, "Photo not found.");
  const [found] = await getDb()
    .select({ video: videos })
    .from(videos)
    .innerJoin(workspaces, eq(workspaces.id, videos.workspaceId))
    .where(and(eq(videos.id, photoId), eq(videos.status, "ready"), isPhoto, sharedWith(code)))
    .limit(1);
  if (!found) throw new HttpError(404, "Photo not found.");
  return { video: found.video, chunks: await loadChunks(found.video) };
}

/** A shared photo's preview image (data URL), or null. */
export async function getSharedThumbnail(code: string, photoId: string): Promise<string | null> {
  if (!SHARE_CODE_PATTERN.test(code) || !isUuid(photoId)) return null;
  const [row] = await getDb()
    .select({ thumbnail: videos.thumbnail })
    .from(videos)
    .innerJoin(workspaces, eq(workspaces.id, videos.workspaceId))
    .where(and(eq(videos.id, photoId), eq(videos.status, "ready"), isPhoto, sharedWith(code)))
    .limit(1);
  return row?.thumbnail ?? null;
}

export async function recordDownload(videoId: string) {
  await getDb()
    .update(videos)
    .set({ downloadCount: sql`${videos.downloadCount} + 1` })
    .where(eq(videos.id, videoId));
}

/**
 * Streams `range` of a video by fetching its chunks from Telegram in order.
 * Holds about two chunks in memory (the current one and a prefetched next one),
 * and checks each chunk's size and SHA-256 against what was uploaded.
 * The first chunk is fetched before returning, so a Telegram outage becomes a
 * clean HTTP error instead of a broken download.
 */
export async function openVideoStream(
  chunks: ChunkRef[],
  chunkSize: number,
  range: ByteRange,
): Promise<ReadableStream<Uint8Array>> {
  const tg = getTelegram();
  const abort = new AbortController();
  const first = Math.floor(range.start / chunkSize);
  const last = Math.floor(range.end / chunkSize);

  const fetchChunk = async (position: number) => {
    const chunk = chunks[position];
    const bytes = await tg.downloadDocument(chunk.fileId, abort.signal);
    if (bytes.byteLength !== chunk.sizeBytes || sha256(bytes) !== chunk.sha256) {
      throw new Error(`Chunk ${chunk.index} came back from Telegram corrupted`);
    }
    return bytes;
  };
  const prefetch = (position: number) => {
    const result = fetchChunk(position);
    result.catch(() => {}); // Handled where it's awaited; avoids noise if the client leaves early.
    return result;
  };

  let position = first;
  let pending: Promise<Uint8Array> | null = prefetch(first);
  await pending;

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (!pending) {
        controller.close();
        return;
      }
      try {
        const bytes = await pending;
        pending = position < last ? prefetch(position + 1) : null;
        const chunkStart = position * chunkSize;
        const from = position === first ? range.start - chunkStart : 0;
        const to = position === last ? range.end - chunkStart + 1 : bytes.byteLength;
        position += 1;
        controller.enqueue(bytes.subarray(from, to));
        if (!pending) controller.close();
      } catch (error) {
        abort.abort();
        console.error("Download stream stopped:", error instanceof Error ? error.message : error);
        controller.error(error);
      }
    },
    cancel() {
      abort.abort();
    },
  });
}
