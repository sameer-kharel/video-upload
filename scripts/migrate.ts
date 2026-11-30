// Applies the SQL migrations in ./drizzle to DATABASE_URL.   Run: npm run db:migrate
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
    console.error("✗ DATABASE_URL is not set. Add your Neon connection string to .env.local.");
    process.exit(1);
  }

  await migrate(drizzle(neon(url)), { migrationsFolder: "drizzle" });
  console.log("✓ Database is up to date.");
}

main().catch((error: unknown) => {
  console.error("✗ Migration failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
