import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, ilike, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { user, videos, workspaceMembers, workspaces } from "@/lib/db/schema";
import { HttpError, isUuid } from "@/lib/errors";

// Workspaces decide who can see what. A file belongs to exactly one workspace,
// and only that workspace's members can see or download it. Every user has a
// private "Personal" workspace; shared ones have an owner, members and an invite link.

export const PERSONAL_WORKSPACE_NAME = "Personal";

export type WorkspaceRole = "owner" | "member";

const newInviteCode = () => randomBytes(18).toString("base64url");

const workspaceNameSchema = z
  .string({ error: "Give the workspace a name." })
  .trim()
  .min(1, { error: "Give the workspace a name." })
  .max(60, { error: "Keep the name under 60 characters." });

function parseName(input: unknown): string {
  const parsed = workspaceNameSchema.safeParse((input as { name?: unknown } | null)?.name);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "That name isn't valid.");
  return parsed.data;
}

/** Returns the user's Personal workspace, creating it if needed (safe to call repeatedly). */
export async function ensurePersonalWorkspace(userId: string): Promise<string> {
  const db = getDb();
  const find = () =>
    db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(and(eq(workspaces.ownerId, userId), eq(workspaces.isPersonal, true)))
      .limit(1);

  let id = (await find())[0]?.id;
  if (!id) {
    // A unique index allows one Personal workspace per user, so a race can't create two.
    const [created] = await db
      .insert(workspaces)
      .values({ name: PERSONAL_WORKSPACE_NAME, ownerId: userId, isPersonal: true, inviteCode: newInviteCode() })
      .onConflictDoNothing()
      .returning({ id: workspaces.id });
    id = created?.id ?? (await find())[0]?.id;
  }
  if (!id) throw new Error(`Couldn't create a Personal workspace for user ${userId}`);
  await db.insert(workspaceMembers).values({ workspaceId: id, userId, role: "owner" }).onConflictDoNothing();
  return id;
}

export type WorkspaceSummary = {
  id: string;
  name: string;
  isPersonal: boolean;
  role: WorkspaceRole;
  ownerName: string;
  memberCount: number;
  fileCount: number;
  totalBytes: number;
  /** First few member names, for avatar stacks. */
  memberNames: string[];
  /** Whether anyone with the public link can see this workspace's photos. */
  hasPublicLink: boolean;
};

/** Every workspace the user belongs to: Personal first, then oldest to newest. */
export async function listMyWorkspaces(userId: string): Promise<WorkspaceSummary[]> {
  await ensurePersonalWorkspace(userId);
  return getDb()
    .select({
      id: workspaces.id,
      name: workspaces.name,
      isPersonal: workspaces.isPersonal,
      role: workspaceMembers.role,
      ownerName: user.name,
      hasPublicLink: sql<boolean>`(${workspaces.publicLinkCode} is not null)`,
      memberCount: sql<number>`(select count(*)::int from workspace_members m where m.workspace_id = ${workspaces.id})`,
      fileCount: sql<number>`(select count(*)::int from videos v where v.workspace_id = ${workspaces.id} and v.status = 'ready')`,
      totalBytes: sql<number>`(select coalesce(sum(v.size_bytes), 0)::float8 from videos v where v.workspace_id = ${workspaces.id} and v.status = 'ready')`,
      memberNamesJoined: sql<string | null>`(select string_agg(s.name, '|') from (select u.name from workspace_members m join "user" u on u.id = m.user_id where m.workspace_id = ${workspaces.id} order by m.joined_at limit 4) s)`,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .innerJoin(user, eq(user.id, workspaces.ownerId))
    .where(eq(workspaceMembers.userId, userId))
    .orderBy(desc(workspaces.isPersonal), asc(workspaces.createdAt))
    .then((rows) =>
      rows.map(({ memberNamesJoined, ...row }) => ({
        ...row,
        hasPublicLink: Boolean(row.hasPublicLink),
        totalBytes: Number(row.totalBytes),
        memberNames: memberNamesJoined ? memberNamesJoined.split("|") : [],
      })),
    );
}

/** The workspace and the user's role in it, or null if they aren't a member. */
export async function getMembership(userId: string, workspaceId: string) {
  if (!isUuid(workspaceId)) return null;
  const [row] = await getDb()
    .select({
      id: workspaces.id,
      name: workspaces.name,
      isPersonal: workspaces.isPersonal,
      ownerId: workspaces.ownerId,
      inviteCode: workspaces.inviteCode,
      publicLinkCode: workspaces.publicLinkCode,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(and(eq(workspaceMembers.userId, userId), eq(workspaceMembers.workspaceId, workspaceId)))
    .limit(1);
  return row ?? null;
}

/** Throws 404 unless the user is a member (and 403 unless they own it, when required). */
export async function requireWorkspace(
  userId: string,
  workspaceId: string,
  { owner = false }: { owner?: boolean } = {},
) {
  const membership = await getMembership(userId, workspaceId);
  if (!membership) throw new HttpError(404, "Workspace not found.");
  if (owner && membership.role !== "owner") {
    throw new HttpError(403, "Only the workspace owner can do that.");
  }
  return membership;
}

export async function createWorkspace(userId: string, input: unknown) {
  const name = parseName(input);
  const db = getDb();
  const [created] = await db
    .insert(workspaces)
    .values({ name, ownerId: userId, inviteCode: newInviteCode() })
    .returning({ id: workspaces.id });
  await db.insert(workspaceMembers).values({ workspaceId: created.id, userId, role: "owner" });
  return { id: created.id, name };
}

export async function renameWorkspace(userId: string, workspaceId: string, input: unknown) {
  const membership = await requireWorkspace(userId, workspaceId, { owner: true });
  if (membership.isPersonal) throw new HttpError(400, "Your Personal workspace can't be renamed.");
  const name = parseName(input);
  await getDb().update(workspaces).set({ name }).where(eq(workspaces.id, workspaceId));
  return { id: workspaceId, name };
}

export type WorkspaceMember = {
  id: string;
  name: string;
  username: string;
  role: WorkspaceRole;
  joinedAt: Date;
};

export async function listMembers(workspaceId: string): Promise<WorkspaceMember[]> {
  const rows = await getDb()
    .select({
      id: user.id,
      name: user.name,
      username: user.username,
      displayUsername: user.displayUsername,
      role: workspaceMembers.role,
      joinedAt: workspaceMembers.joinedAt,
    })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(eq(workspaceMembers.workspaceId, workspaceId))
    .orderBy(asc(workspaceMembers.role), asc(workspaceMembers.joinedAt));
  return rows.map(({ displayUsername, username, ...rest }) => ({
    ...rest,
    username: displayUsername || username || "",
  }));
}

export type PersonSuggestion = { id: string; name: string; username: string; isMember: boolean };

/**
 * People with an account whose username starts with, or whose name contains, what
 * the owner typed, for the "Add people" box. Owners only. Emails are never
 * returned; a full email address finds that exact account and nothing else, so
 * the box can't be used to discover other people's emails.
 */
export async function searchPeople(actorId: string, workspaceId: string, query: string): Promise<PersonSuggestion[]> {
  const membership = await requireWorkspace(actorId, workspaceId, { owner: true });
  if (membership.isPersonal) return [];
  const q = query.trim().replace(/^@/, "").toLowerCase().slice(0, 64);
  if (!q) return [];

  // Escape LIKE wildcards: "_" is allowed in usernames.
  const escaped = q.replace(/[\\%_]/g, (char) => `\\${char}`);
  const match = q.includes("@")
    ? sql`lower(${user.email}) = ${q}`
    : or(ilike(user.username, `${escaped}%`), ilike(user.name, `%${escaped}%`));

  const rows = await getDb()
    .select({
      id: user.id,
      name: user.name,
      username: user.username,
      displayUsername: user.displayUsername,
      isMember: sql<boolean>`exists (select 1 from workspace_members m where m.workspace_id = ${workspaceId} and m.user_id = ${user.id})`,
    })
    .from(user)
    .where(match)
    // Exact username first, then usernames starting with the text, then name matches.
    .orderBy(
      sql`case when ${user.username} = ${q} then 0 when ${user.username} like ${`${escaped}%`} then 1 else 2 end`,
      asc(user.username),
    )
    .limit(8);

  return rows.map(({ displayUsername, username, ...rest }) => ({
    ...rest,
    username: displayUsername || username || "",
    isMember: Boolean(rest.isMember),
  }));
}

/** Adds someone who has already signed up, found by username (with or without @) or email. */
export async function addMember(actorId: string, workspaceId: string, input: unknown) {
  const membership = await requireWorkspace(actorId, workspaceId, { owner: true });
  if (membership.isPersonal) {
    throw new HttpError(400, "Your Personal workspace is private. Create a shared workspace to add people.");
  }

  const raw = (input as { identifier?: unknown } | null)?.identifier;
  const identifier = typeof raw === "string" ? raw.trim().replace(/^@/, "").toLowerCase() : "";
  if (!identifier) throw new HttpError(400, "Enter a username or an email address.");

  const [found] = await getDb()
    .select({ id: user.id, name: user.name, username: user.username, displayUsername: user.displayUsername })
    .from(user)
    .where(identifier.includes("@") ? sql`lower(${user.email}) = ${identifier}` : eq(user.username, identifier))
    .limit(1);
  if (!found) {
    throw new HttpError(
      404,
      identifier.includes("@")
        ? "No one has signed up with that email yet. Send them the invite link instead."
        : "No one has that username. Check the spelling, or send them the invite link.",
    );
  }

  const handle = found.displayUsername || found.username || found.name;
  const inserted = await getDb()
    .insert(workspaceMembers)
    .values({ workspaceId, userId: found.id, role: "member" })
    .onConflictDoNothing()
    .returning({ userId: workspaceMembers.userId });
  if (inserted.length === 0) throw new HttpError(409, `@${handle} is already in this workspace.`);
  return { id: found.id, name: found.name, username: handle };
}

/** Owners remove members; members remove themselves (leave). Owners can't leave. */
export async function removeMember(actorId: string, workspaceId: string, targetUserId: string) {
  const membership = await requireWorkspace(actorId, workspaceId);
  const leaving = targetUserId === actorId;
  if (leaving && membership.role === "owner") {
    throw new HttpError(400, "You own this workspace, so you can't leave it.");
  }
  if (!leaving && membership.role !== "owner") {
    throw new HttpError(403, "Only the workspace owner can remove people.");
  }
  const removed = await getDb()
    .delete(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, targetUserId),
        eq(workspaceMembers.role, "member"),
      ),
    )
    .returning({ userId: workspaceMembers.userId });
  if (removed.length === 0) throw new HttpError(404, "That person isn't a member of this workspace.");
  return { left: leaving };
}

/** A new invite link; the old one stops working. */
export async function resetInviteCode(actorId: string, workspaceId: string) {
  const membership = await requireWorkspace(actorId, workspaceId, { owner: true });
  if (membership.isPersonal) throw new HttpError(400, "Personal workspaces don't have invite links.");
  const inviteCode = newInviteCode();
  await getDb().update(workspaces).set({ inviteCode }).where(eq(workspaces.id, workspaceId));
  return { inviteCode };
}

/** What the invite page shows. Null for unknown codes and Personal workspaces. */
export async function getInvite(code: string) {
  if (!SHARE_CODE_PATTERN.test(code)) return null;
  const [row] = await getDb()
    .select({
      id: workspaces.id,
      name: workspaces.name,
      ownerName: user.name,
      memberCount: sql<number>`(select count(*)::int from workspace_members m where m.workspace_id = ${workspaces.id})`,
    })
    .from(workspaces)
    .innerJoin(user, eq(user.id, workspaces.ownerId))
    .where(and(eq(workspaces.inviteCode, code), eq(workspaces.isPersonal, false)))
    .limit(1);
  return row ?? null;
}

export async function joinWorkspace(userId: string, code: string) {
  const invite = await getInvite(code);
  if (!invite) throw new HttpError(404, "This invite link isn't valid any more. Ask for a new one.");
  await getDb()
    .insert(workspaceMembers)
    .values({ workspaceId: invite.id, userId, role: "member" })
    .onConflictDoNothing();
  return { workspaceId: invite.id };
}

/* ------------------------------------------------------------------ */
/* Public photo link                                                  */
/* ------------------------------------------------------------------ */

/** Share codes are random, URL-safe and hard to guess (18 random bytes). */
export const SHARE_CODE_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

/**
 * Turns on the public photo link (/s/<code>), so anyone with it can see the
 * workspace's photos without an account. Owners only, shared workspaces only.
 * With `reset`, a new link replaces the current one, which stops working.
 */
export async function enablePublicLink(actorId: string, workspaceId: string, { reset = false } = {}) {
  const membership = await requireWorkspace(actorId, workspaceId, { owner: true });
  if (membership.isPersonal) {
    throw new HttpError(400, "Your Personal workspace is private. Put the photos in a shared workspace to share them with a link.");
  }
  if (membership.publicLinkCode && !reset) return { code: membership.publicLinkCode };
  const code = newInviteCode();
  await getDb().update(workspaces).set({ publicLinkCode: code }).where(eq(workspaces.id, workspaceId));
  return { code };
}

/** Turns the public link off: it stops working at once. Owners only. */
export async function disablePublicLink(actorId: string, workspaceId: string) {
  await requireWorkspace(actorId, workspaceId, { owner: true });
  await getDb().update(workspaces).set({ publicLinkCode: null }).where(eq(workspaces.id, workspaceId));
  return { code: null };
}

/** Number of ready files in a workspace (for headers). */
export async function countFiles(workspaceId: string): Promise<number> {
  const [row] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(videos)
    .where(and(eq(videos.workspaceId, workspaceId), eq(videos.status, "ready")));
  return row?.n ?? 0;
}
