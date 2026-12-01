import "server-only";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getDatabaseEnv } from "@/lib/env";
import { isNeonUrl, postgresOptions } from "./connection";
import { localDbHolder } from "./local-holder";
import * as schema from "./schema";

function createNeonDb(url: string) {
  return drizzle(neon(url), { schema });
}

// All three drivers (Neon HTTP, postgres.js, local PGlite) give a Drizzle Postgres
// database with the same query API; the app is typed against the Neon one.
export type Database = ReturnType<typeof createNeonDb>;

function createDb(): Database {
  const { DATABASE_URL } = getDatabaseEnv();
  if (DATABASE_URL) {
    if (isNeonUrl(DATABASE_URL)) return createNeonDb(DATABASE_URL);
    // Supabase or any other Postgres.
    const client = postgres(DATABASE_URL, postgresOptions(DATABASE_URL, { max: 5 }));
    return drizzlePostgres(client, { schema }) as unknown as Database;
  }

  if (process.env.VERCEL) {
    throw new Error(
      "Environment problem (database): DATABASE_URL is not set. In your Vercel project, add a Supabase or Neon connection string as DATABASE_URL, then redeploy.",
    );
  }
  // Local development without DATABASE_URL: the PGlite database started by src/instrumentation.ts.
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
