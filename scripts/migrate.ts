// Applies the SQL migrations in ./drizzle to DATABASE_URL (Supabase, Neon or any Postgres).
// Run: npm run db:migrate. On Vercel this runs automatically before every build (vercel.json).
import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import { migrate as migrateNeon } from "drizzle-orm/neon-http/migrator";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import { migrate as migratePostgres } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { allowSlowConnections } from "../src/lib/network";
import { isNeonUrl, postgresOptions } from "../src/lib/db/connection";

async function main() {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // No .env.local: use the current environment.
  }

  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    if (process.env.VERCEL) {
      console.error(
        "✗ DATABASE_URL is not set. In your Vercel project, add your Supabase (or Neon) connection string as DATABASE_URL, then redeploy.",
      );
      process.exit(1);
    }
    console.log(
      "No DATABASE_URL set, so nothing to do: locally the app uses a database in .data/ and sets it up itself when it starts.",
    );
    return;
  }

  allowSlowConnections();
  if (isNeonUrl(url)) {
    await migrateNeon(drizzleNeon(neon(url)), { migrationsFolder: "drizzle" });
  } else {
    const client = postgres(url, { ...postgresOptions(url, { max: 1 }), onnotice: () => {} });
    try {
      await migratePostgres(drizzlePostgres(client), { migrationsFolder: "drizzle" });
    } finally {
      await client.end();
    }
  }
  console.log("✓ Database is up to date.");
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error("✗ Migration failed:", message);
  if (/ENETUNREACH|EHOSTUNREACH/.test(message)) {
    console.error(
      "  Your network can't reach this address (often IPv6). With Supabase, use the pooler connection string (…pooler.supabase.com), not the direct db.….supabase.co one.",
    );
  }
  if (/password authentication failed/i.test(message)) {
    console.error("  Check the database password in DATABASE_URL (special characters must be URL-encoded, e.g. @ → %40).");
  }
  process.exit(1);
});
