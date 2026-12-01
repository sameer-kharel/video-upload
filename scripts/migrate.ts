// Applies the SQL migrations in ./drizzle to DATABASE_URL (Neon).   Run: npm run db:migrate
// On Vercel this runs automatically before every build (see vercel.json).
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { migrate } from "drizzle-orm/neon-http/migrator";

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
        "✗ DATABASE_URL is not set. In your Vercel project, open Storage and connect a Neon database, then redeploy.",
      );
      process.exit(1);
    }
    console.log(
      "No DATABASE_URL set, so nothing to do: locally the app uses a database in .data/ and sets it up itself when it starts.",
    );
    return;
  }

  await migrate(drizzle(neon(url)), { migrationsFolder: "drizzle" });
  console.log("✓ Database is up to date.");
}

main().catch((error: unknown) => {
  console.error("✗ Migration failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
