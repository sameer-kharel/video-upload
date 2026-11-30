import "server-only";
import { z } from "zod";
import { MiB } from "@/lib/video-types";

// Environment variables are validated lazily, on first use, and per concern.
// That keeps `next build` working without secrets and lets you try sign-up
// before Telegram is configured. Errors name the exact variable to fix.

const blankToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const wholeNumber = (min: number, max: number, fallback: number) => {
  const message = `must be a whole number from ${min} to ${max}`;
  return z.preprocess(
    blankToUndefined,
    z.coerce
      .number({ error: message })
      .int({ error: message })
      .min(min, { error: message })
      .max(max, { error: message })
      .default(fallback),
  );
};

const databaseSchema = z.object({
  DATABASE_URL: z.preprocess(
    blankToUndefined,
    z.string({ error: "is not set (use your Neon Postgres connection string)" }),
  ),
});

const authSchema = z.object({
  BETTER_AUTH_SECRET: z.preprocess(
    blankToUndefined,
    z
      .string({ error: "is not set (generate one with: openssl rand -base64 32)" })
      .min(32, { error: "must be at least 32 characters (openssl rand -base64 32)" }),
  ),
  BETTER_AUTH_URL: z.preprocess(
    blankToUndefined,
    z.url({ error: "must be a full URL such as http://localhost:3000" }).optional(),
  ),
});

const telegramSchema = z.object({
  TELEGRAM_BOT_TOKEN: z.preprocess(
    blankToUndefined,
    z
      .string({ error: "is not set (create a bot with @BotFather)" })
      .regex(/^\d+:[A-Za-z0-9_-]{20,}$/, {
        error: "doesn't look like a bot token (expected 123456789:AA…)",
      }),
  ),
  TELEGRAM_CHAT_ID: z.preprocess(
    blankToUndefined,
    z
      .string({ error: "is not set (run `npm run telegram:check` to find it)" })
      .regex(/^-?\d+$/, { error: "must be a number such as -1001234567890" }),
  ),
});

const uploadSchema = z.object({
  MAX_UPLOAD_MB: wholeNumber(1, 2048, 200),
  // 4 MiB keeps each request under Vercel's 4.5 MB body limit. Telegram's
  // 20 MB getFile cap means a chunk can never exceed 19.
  UPLOAD_CHUNK_MB: wholeNumber(1, 19, 4),
});

function createReader<Schema extends z.ZodType>(purpose: string, schema: Schema) {
  let cached: z.output<Schema> | undefined;
  return (): z.output<Schema> => {
    if (cached !== undefined) return cached;
    const result = schema.safeParse(process.env);
    if (!result.success) {
      const problems = result.error.issues
        .map((issue) => `${issue.path.join(".")} ${issue.message}`)
        .join("; ");
      throw new Error(`Environment problem (${purpose}): ${problems}. See .env.example.`);
    }
    cached = result.data;
    return cached;
  };
}

export const getDatabaseEnv = createReader("database", databaseSchema);
export const getAuthEnv = createReader("authentication", authSchema);
export const getTelegramEnv = createReader("Telegram storage", telegramSchema);
const getUploadEnv = createReader("uploads", uploadSchema);

export function getUploadLimits() {
  const { MAX_UPLOAD_MB, UPLOAD_CHUNK_MB } = getUploadEnv();
  return {
    maxUploadMb: MAX_UPLOAD_MB,
    maxUploadBytes: MAX_UPLOAD_MB * MiB,
    chunkSize: UPLOAD_CHUNK_MB * MiB,
  };
}
