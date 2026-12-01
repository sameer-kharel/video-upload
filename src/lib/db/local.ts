// Local development database: PGlite (real Postgres compiled to WebAssembly),
// stored in .data/pglite. Used only when DATABASE_URL isn't set and the app is
// not running on Vercel. Started from src/instrumentation.ts, before the first request.
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { localDbHolder } from "./local-holder";
import * as schema from "./schema";

// LOCAL_DB_DIR can point somewhere else, e.g. to try things without touching your data.
export const LOCAL_DB_DIR = process.env.LOCAL_DB_DIR?.trim() || path.join(process.cwd(), ".data", "pglite");

/** Opens the local database once per process and brings its tables up to date. */
export async function startLocalDb(): Promise<void> {
  const holder = localDbHolder();
  holder.ready ??= (async () => {
    fs.mkdirSync(LOCAL_DB_DIR, { recursive: true });
    const db = drizzle(new PGlite(LOCAL_DB_DIR), { schema });
    await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
    holder.db = db;
    console.log(`Using the local database in ${path.relative(process.cwd(), LOCAL_DB_DIR) || LOCAL_DB_DIR} (set DATABASE_URL to use Supabase or Neon instead).`);
  })();
  await holder.ready;
}
