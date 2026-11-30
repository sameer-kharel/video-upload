import "server-only";
import { createHash } from "node:crypto";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { VIDEOS_PER_PAGE } from "@/lib/config";
import { getDb } from "@/lib/db";
import { user, videoChunks, videos, type Video } from "@/lib/db/schema";
import { getTelegramEnv, getUploadLimits } from "@/lib/env";
import { HttpError, isUuid } from "@/lib/errors";
import type { ByteRange } from "@/lib/range";
import { createTelegramClient, type TelegramClient } from "@/lib/telegram";
import { isAllowedVideoFile, resolveMimeType, VIDEO_FORMATS_LABEL } from "@/lib/video-types";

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
  mimeType: z.string().max(100).nullish(),
  sizeBytes: z
    .number({ error: "The file size is missing." })
    .int({ error: "The file size isn't valid." })
    .positive({ error: "That file is empty." }),
});

/** Step 1: create the video row and tell the browser how to split the file. */
export async function createUpload(userId: string, input: unknown) {
  const parsed = newUploadSchema.safeParse(input);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? "Those upload details aren't valid.");
  }
  const { title, description, fileName, mimeType, sizeBytes } = parsed.data;
  if (!isAllowedVideoFile(fileName)) {
    throw new HttpError(400, `Only videos can be uploaded (${VIDEO_FORMATS_LABEL}).`);
  }

  const { maxUploadBytes, maxUploadMb, chunkSize } = getUploadLimits();
  if (sizeBytes > maxUploadBytes) {
    throw new HttpError(413, `Videos can be at most ${maxUploadMb} MB.`);
  }

  const totalChunks = Math.ceil(sizeBytes / chunkSize);
  const [created] = await getDb()
    .insert(videos)
    .values({
      userId,
      title,
      description: description || null,
      fileName,
      mimeType: resolveMimeType(fileName, mimeType),
      sizeBytes,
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
  sizeBytes: number;
  downloadCount: number;
  createdAt: Date;
  uploaderName: string;
};

export async function listReadyVideos(
  page: number,
): Promise<{ items: VideoListItem[]; hasMore: boolean }> {
  const rows = await getDb()
    .select({
      id: videos.id,
      title: videos.title,
      fileName: videos.fileName,
      sizeBytes: videos.sizeBytes,
      downloadCount: videos.downloadCount,
      createdAt: videos.createdAt,
      uploaderName: user.name,
    })
    .from(videos)
    .innerJoin(user, eq(videos.userId, user.id))
    .where(eq(videos.status, "ready"))
    .orderBy(desc(videos.createdAt))
    .limit(VIDEOS_PER_PAGE + 1)
    .offset((page - 1) * VIDEOS_PER_PAGE);

  return { items: rows.slice(0, VIDEOS_PER_PAGE), hasMore: rows.length > VIDEOS_PER_PAGE };
}

export async function getVideoDetail(videoId: string) {
  if (!isUuid(videoId)) return null;
  const [row] = await getDb()
    .select({
      id: videos.id,
      title: videos.title,
      description: videos.description,
      fileName: videos.fileName,
      mimeType: videos.mimeType,
      sizeBytes: videos.sizeBytes,
      downloadCount: videos.downloadCount,
      createdAt: videos.createdAt,
      uploaderId: videos.userId,
      uploaderName: user.name,
    })
    .from(videos)
    .innerJoin(user, eq(videos.userId, user.id))
    .where(and(eq(videos.id, videoId), eq(videos.status, "ready")))
    .limit(1);
  return row ?? null;
}

/* ------------------------------------------------------------------ */
/* Downloading                                                        */
/* ------------------------------------------------------------------ */

type ChunkRef = { index: number; sizeBytes: number; sha256: string; fileId: string };

export async function getDownloadableVideo(videoId: string) {
  if (!isUuid(videoId)) throw new HttpError(404, "Video not found.");
  const db = getDb();
  const [video] = await db
    .select()
    .from(videos)
    .where(and(eq(videos.id, videoId), eq(videos.status, "ready")))
    .limit(1);
  if (!video) throw new HttpError(404, "Video not found.");

  const chunks: ChunkRef[] = await db
    .select({
      index: videoChunks.chunkIndex,
      sizeBytes: videoChunks.sizeBytes,
      sha256: videoChunks.sha256,
      fileId: videoChunks.tgFileId,
    })
    .from(videoChunks)
    .where(eq(videoChunks.videoId, videoId))
    .orderBy(asc(videoChunks.chunkIndex));

  if (chunks.length !== video.totalChunks) {
    throw new Error(
      `Video ${videoId} is marked ready but has ${chunks.length}/${video.totalChunks} chunks`,
    );
  }
  return { video, chunks };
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
