// Runs once when the server starts, before it handles requests (never during `next build`).
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // No DATABASE_URL and not on Vercel → start the local development database.
  if (!process.env.DATABASE_URL?.trim() && !process.env.VERCEL) {
    const { startLocalDb } = await import("./lib/db/local");
    await startLocalDb();
  }
}
