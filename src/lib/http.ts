import "server-only";
import { HttpError } from "@/lib/errors";
import { getSessionUser, type SessionUser } from "@/lib/session";
import { TelegramError } from "@/lib/telegram";

/** The signed-in user, or a 401 error. Every API route calls this. */
export async function requireUser(request: Request): Promise<SessionUser> {
  const user = await getSessionUser(request);
  if (!user) throw new HttpError(401, "Please log in first.");
  return user;
}

function jsonError(
  status: number,
  error: string,
  details?: Record<string, unknown>,
  headers?: HeadersInit,
) {
  return Response.json({ error, ...details }, { status, headers });
}

/** Runs a route handler and turns thrown errors into JSON responses with the right status. */
export async function handleRoute(handler: () => Promise<Response>): Promise<Response> {
  try {
    return await handler();
  } catch (error) {
    if (error instanceof HttpError) return jsonError(error.status, error.message, error.details);

    if (error instanceof TelegramError) {
      if (error.status === 429) {
        const retryAfter = Math.max(1, Math.ceil(error.retryAfter ?? 5));
        return jsonError(
          429,
          `The server is busy. Retrying in ${retryAfter} s.`,
          { retryAfter },
          { "Retry-After": String(retryAfter) },
        );
      }
      console.error(error.message); // Telegram errors never contain the bot token.
      return jsonError(502, "Storage didn't respond properly. Please try again.");
    }

    console.error("Unexpected error:", error);
    // In development, show the real reason (e.g. a missing env variable) to speed up setup.
    const message =
      process.env.NODE_ENV !== "production" && error instanceof Error
        ? error.message
        : "Something went wrong on our side. Please try again.";
    return jsonError(500, message);
  }
}

/** Parses a JSON body, or throws a 400 with a friendly message. */
export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, "Send the details as JSON.");
  }
}

/** Reads the request body, refusing to buffer more than `maxBytes`. */
export async function readBody(request: Request, maxBytes: number): Promise<ArrayBuffer> {
  if (!request.body) return new ArrayBuffer(0);
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new HttpError(413, `This chunk is larger than the expected ${maxBytes} bytes.`);
    }
    parts.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    body.set(part, offset);
    offset += part.byteLength;
  }
  return body.buffer;
}

/**
 * Content-Disposition with an ASCII fallback and an RFC 5987 UTF-8 file name.
 * "attachment" downloads the file; "inline" lets the browser show it (photos on the public page).
 */
export function contentDisposition(fileName: string, type: "attachment" | "inline" = "attachment"): string {
  const cleaned =
    Array.from(fileName)
      .map((char) => {
        const code = char.codePointAt(0) ?? 0;
        return code < 32 || code === 127 || char === '"' || char === "\\" || char === "/" ? "_" : char;
      })
      .join("")
      .trim() || "video";
  const ascii = cleaned.replace(/[^\x20-\x7e]/g, "_");
  const encoded = encodeURIComponent(cleaned).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
