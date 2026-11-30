import "server-only";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { getDatabaseEnv } from "@/lib/env";
import * as schema from "./schema";

function createDb() {
  return drizzle(neon(getDatabaseEnv().DATABASE_URL), { schema });
}

export type Database = ReturnType<typeof createDb>;

let db: Database | undefined;

/** Created on first use, so builds and tests don't need DATABASE_URL. */
export function getDb(): Database {
  db ??= createDb();
  return db;
}
