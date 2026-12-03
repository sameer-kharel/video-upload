// Database schema. Relative imports only: drizzle-kit loads this file directly.
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

export * from "./auth-schema";

/**
 * A workspace is a shared space: its members can see and download every file in it.
 * Every user also has one private "Personal" workspace (is_personal) that only they can see.
 */
export const workspaces = pgTable(
  "workspaces",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    isPersonal: boolean("is_personal").notNull().default(false),
    /** Secret part of the invite link (/join/<code>). Resetting it disables old links. */
    inviteCode: text("invite_code").notNull().unique(),
    /**
     * Secret part of the public photo link (/s/<code>): anyone with it can see the
     * workspace's photos without an account. Null means the link is off.
     */
    publicLinkCode: text("public_link_code").unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("workspaces_owner_id_idx").on(table.ownerId),
    // At most one Personal workspace per user.
    uniqueIndex("workspaces_one_personal_per_owner").on(table.ownerId).where(sql`${table.isPersonal}`),
  ],
);

export const workspaceRole = pgEnum("workspace_role", ["owner", "member"]);

export const workspaceMembers = pgTable(
  "workspace_members",
  {
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: workspaceRole("role").notNull().default("member"),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.userId] }),
    index("workspace_members_user_id_idx").on(table.userId),
  ],
);

export const videoStatus = pgEnum("video_status", ["uploading", "ready", "failed"]);

export const videos = pgTable(
  "videos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Only members of this workspace can see and download the file. */
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    chunkSize: integer("chunk_size").notNull(),
    totalChunks: integer("total_chunks").notNull(),
    status: videoStatus("status").notNull().default("uploading"),
    downloadCount: integer("download_count").notNull().default(0),
    /** Small preview image made in the browser at upload time (data URL, ≤ ~180 KB). */
    thumbnail: text("thumbnail"),
    /** Length of a video or audio file, read in the browser at upload time. */
    durationSeconds: integer("duration_seconds"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    index("videos_status_created_at_idx").on(table.status, table.createdAt.desc()),
    index("videos_user_id_idx").on(table.userId),
    index("videos_workspace_status_created_at_idx").on(
      table.workspaceId,
      table.status,
      table.createdAt.desc(),
    ),
  ],
);

/** One row per piece of a file. Each piece is one document in the storage group. */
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

export type Workspace = typeof workspaces.$inferSelect;
export type Video = typeof videos.$inferSelect;
export type VideoChunk = typeof videoChunks.$inferSelect;
