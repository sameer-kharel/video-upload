import "server-only";
import { headers } from "next/headers";

/** "https://example.com" for the current request, for links people copy (invite and public links). */
export async function getRequestOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const protocol = h.get("x-forwarded-proto") ?? (/^(localhost|127\.0\.0\.1)/.test(host) ? "http" : "https");
  return `${protocol}://${host}`;
}
