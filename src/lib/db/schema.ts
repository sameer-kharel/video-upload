// Database schema. Relative imports only: drizzle-kit loads this file directly.
import {
  bigint,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

export * from "./auth-schema";

export const videoStatus = pgEnum("video_status", ["uploading", "ready", "failed"]);

export const videos = pgTable(
  "videos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    chunkSize: integer("chunk_size").notNull(),
    totalChunks: integer("total_chunks").notNull(),
    status: videoStatus("status").notNull().default("uploading"),
    downloadCount: integer("download_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    index("videos_status_created_at_idx").on(table.status, table.createdAt.desc()),
    index("videos_user_id_idx").on(table.userId),
  ],
);

/** One row per piece of a video. Each piece is one document in the Telegram group. */
export const videoChunks = pgTable(
  "video_chunks",
  {
    videoId: uuid("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    chunkIndex: integer("chunk_index").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256: text("sha256").notNull(),
    // file_id only works for the bot that uploaded the file, so the chat and
    // message ids are kept too: with them the file can be recovered later.
    tgChatId: text("tg_chat_id").notNull(),
    tgMessageId: bigint("tg_message_id", { mode: "number" }).notNull(),
    tgFileId: text("tg_file_id").notNull(),
    tgFileUniqueId: text("tg_file_unique_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.videoId, table.chunkIndex] })],
);

export type Video = typeof videos.$inferSelect;
export type VideoChunk = typeof videoChunks.$inferSelect;
