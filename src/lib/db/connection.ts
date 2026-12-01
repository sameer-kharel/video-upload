// Which Postgres driver to use for a DATABASE_URL. Shared by the app and scripts/migrate.ts.
//
// - Neon (…neon.tech): Neon's HTTP driver, fastest on serverless.
// - Anything else (Supabase, a local or self-hosted Postgres): postgres.js over TCP.

export function isNeonUrl(url: string): boolean {
  try {
    return new URL(url).hostname.endsWith(".neon.tech");
  } catch {
    return false;
  }
}

/** postgres.js options that work with Supabase's poolers and plain Postgres alike. */
export function postgresOptions(url: string, { max }: { max: number }) {
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    // Let postgres.js report the malformed URL.
  }
  const local = host === "localhost" || host === "127.0.0.1" || host === "::1";
  return {
    // Supabase's transaction pooler (port 6543) doesn't support prepared statements.
    prepare: false,
    max,
    idle_timeout: 20,
    connect_timeout: 15,
    // Hosted databases (Supabase included) require TLS; a local Postgres usually has none.
    ssl: local || url.includes("sslmode=disable") ? (false as const) : ("require" as const),
  };
}
