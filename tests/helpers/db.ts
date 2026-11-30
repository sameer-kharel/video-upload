import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "@/lib/db/schema";
import type { SessionUser } from "@/lib/session";

/** A fresh in-memory Postgres with the app's real migrations applied. */
export async function createTestDb() {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  return { db, close: () => client.close() };
}

export type TestDb = Awaited<ReturnType<typeof createTestDb>>["db"];

export async function insertUser(db: TestDb, name = "Test User"): Promise<SessionUser> {
  const user = {
    id: crypto.randomUUID(),
    name,
    email: `${crypto.randomUUID()}@example.com`,
  };
  await db.insert(schema.user).values(user);
  return user;
}
