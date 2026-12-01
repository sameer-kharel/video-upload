import "server-only";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { getDatabaseEnv } from "@/lib/env";
import { localDbHolder } from "./local-holder";
import * as schema from "./schema";

function createNeonDb(url: string) {
  return drizzle(neon(url), { schema });
}

export type Database = ReturnType<typeof createNeonDb>;

function createDb(): Database {
  const { DATABASE_URL } = getDatabaseEnv();
  if (DATABASE_URL) return createNeonDb(DATABASE_URL);

  if (process.env.VERCEL) {
    throw new Error(
      "Environment problem (database): DATABASE_URL is not set. In your Vercel project, open Storage and connect a Neon database, then redeploy.",
    );
  }
  // Local development without DATABASE_URL: the PGlite database started by
  // src/instrumentation.ts. Both are Drizzle Postgres databases with the same query API.
  const local = localDbHolder().db;
  if (!local) {
    throw new Error("The local database isn't running. Restart the server (npm run dev).");
  }
  return local as Database;
}

let db: Database | undefined;

/** Created on first use, so builds and tests don't need a database. */
export function getDb(): Database {
  db ??= createDb();
  return db;
}
