// Minimal Telegram Bot API client built on fetch — no SDK, no environment access.
// The bot token is part of every Telegram URL, so this module never puts a URL
// (or the token) into an error message, and file URLs never leave this file.
import { allowSlowConnections } from "./network";

const DEFAULT_API_BASE = "https://api.telegram.org";

/** Attempts for calls that are safe to repeat (reads, getFile, downloads). */
const SAFE_ATTEMPTS = 3;

/** "couldn't reach Telegram (ETIMEDOUT, ENETUNREACH)" — the codes say what went wrong. */
function describeNetworkFailure(error: unknown): string {
  const cause = (error as { cause?: { code?: string; errors?: { code?: string }[] } })?.cause;
  const codes = (cause?.errors?.map((inner) => inner.code) ?? [cause?.code]).filter(Boolean);
  return codes.length > 0 ? `couldn't reach Telegram (${[...new Set(codes)].join(", ")})` : "couldn't reach Telegram";
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class TelegramError extends Error {
  readonly status: number;
  readonly retryAfter?: number;
  readonly migrateToChatId?: number;

  constructor(
    message: string,
    details: { status: number; retryAfter?: number; migrateToChatId?: number },
  ) {
    super(message);
    this.name = "TelegramError";
    this.status = details.status;
    this.retryAfter = details.retryAfter;
    this.migrateToChatId = details.migrateToChatId;
  }
}

type ApiResponse<T> =
  | { ok: true; result: T }
  | {
      ok: false;
      error_code?: number;
      description?: string;
      parameters?: { retry_after?: number; migrate_to_chat_id?: number };
    };

export type TelegramChat = { id: number; type: string; title?: string; username?: string };

export type TelegramUpdate = {
  update_id: number;
  message?: { chat: TelegramChat };
  my_chat_member?: { chat: TelegramChat };
  channel_post?: { chat: TelegramChat };
};

export type StoredDocument = {
  messageId: number;
  fileId: string;
  fileUniqueId: string;
  fileSize: number;
};

type ClientOptions = {
  token: string;
  apiBase?: string;
  /** Per-request timeout. Keep it below the route's maxDuration. */
  timeoutMs?: number;
};

export function createTelegramClient({
  token,
  apiBase = DEFAULT_API_BASE,
  timeoutMs = 45_000,
}: ClientOptions) {
  allowSlowConnections();
  const redact = (text: string) => text.split(token).join("<bot-token>");

  /**
   * One HTTP request to Telegram. Network failures (not timeouts or cancellations)
   * are retried up to `attempts` times, so pass 1 for calls that must not repeat.
   */
  async function send(
    label: string,
    url: string,
    init: RequestInit,
    { signal, attempts = 1 }: { signal?: AbortSignal; attempts?: number } = {},
  ) {
    for (let attempt = 1; ; attempt++) {
      const timeout = AbortSignal.timeout(timeoutMs);
      try {
        return await fetch(url, {
          ...init,
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        });
      } catch (error) {
        const name = error instanceof Error ? error.name : "";
        const cancelled = name === "AbortError" || signal?.aborted === true;
        if (!cancelled && name !== "TimeoutError" && attempt < attempts) {
          await wait(500 * attempt);
          continue;
        }
        const reason = name === "TimeoutError" ? "timed out" : cancelled ? "was cancelled" : describeNetworkFailure(error);
        throw new TelegramError(redact(`Telegram ${label}: request ${reason}`), { status: 0 });
      }
    }
  }

  async function call<T>(
    method: string,
    body: Record<string, unknown> | FormData,
    { signal, attempts = SAFE_ATTEMPTS }: { signal?: AbortSignal; attempts?: number } = {},
  ): Promise<T> {
    const isForm = body instanceof FormData;
    const response = await send(
      method,
      `${apiBase}/bot${token}/${method}`,
      {
        method: "POST",
        body: isForm ? body : JSON.stringify(body),
        headers: isForm ? undefined : { "content-type": "application/json" },
      },
      { signal, attempts },
    );

    let payload: ApiResponse<T>;
    try {
      payload = (await response.json()) as ApiResponse<T>;
    } catch {
      throw new TelegramError(`Telegram ${method}: unreadable response (HTTP ${response.status})`, {
        status: response.status || 502,
      });
    }

    if (!payload.ok) {
      throw new TelegramError(
        redact(`Telegram ${method} failed: ${payload.description ?? `HTTP ${response.status}`}`),
        {
          status: payload.error_code ?? response.status,
          retryAfter: payload.parameters?.retry_after,
          migrateToChatId: payload.parameters?.migrate_to_chat_id,
        },
      );
    }
    return payload.result;
  }

  return {
    getMe() {
      return call<{ id: number; first_name: string; username?: string }>("getMe", {});
    },

    getChat(chatId: string) {
      return call<TelegramChat>("getChat", { chat_id: chatId });
    },

    getUpdates() {
      return call<TelegramUpdate[]>("getUpdates", {});
    },

    /** Uploads bytes as a plain document (bots may upload up to 50 MB per file). */
    async sendDocument(input: {
      chatId: string;
      data: ArrayBuffer;
      fileName: string;
      caption?: string;
    }): Promise<StoredDocument> {
      const form = new FormData();
      form.set("chat_id", input.chatId);
      form.set("document", new Blob([input.data], { type: "application/octet-stream" }), input.fileName);
      if (input.caption) form.set("caption", input.caption);
      // Keep chunks as raw documents: no type sniffing, no notification sound.
      form.set("disable_content_type_detection", "true");
      form.set("disable_notification", "true");

      // Not retried here: a lost reply would create a duplicate message. The
      // browser retries the whole piece instead, which is safe (it's upserted).
      const message = await call<{
        message_id: number;
        document?: { file_id: string; file_unique_id: string; file_size?: number };
      }>("sendDocument", form, { attempts: 1 });

      if (!message.document) {
        throw new TelegramError("Telegram sendDocument: the reply had no document", { status: 502 });
      }
      return {
        messageId: message.message_id,
        fileId: message.document.file_id,
        fileUniqueId: message.document.file_unique_id,
        fileSize: message.document.file_size ?? input.data.byteLength,
      };
    },

    /** Downloads a stored document (bots may download up to 20 MB per file). */
    async downloadDocument(fileId: string, signal?: AbortSignal): Promise<Uint8Array> {
      const file = await call<{ file_path?: string }>("getFile", { file_id: fileId }, { signal });
      if (!file.file_path) {
        throw new TelegramError("Telegram getFile: no file path returned", { status: 502 });
      }
      // This URL contains the bot token. It is fetched here, server-side, only.
      const response = await send(
        "file download",
        `${apiBase}/file/bot${token}/${file.file_path}`,
        { method: "GET" },
        { signal, attempts: SAFE_ATTEMPTS },
      );
      if (!response.ok) {
        throw new TelegramError(`Telegram file download failed (HTTP ${response.status})`, {
          status: response.status === 429 ? 429 : 502,
        });
      }
      return new Uint8Array(await response.arrayBuffer());
    },

    deleteMessage(chatId: string, messageId: number) {
      return call<boolean>("deleteMessage", { chat_id: chatId, message_id: messageId });
    },

    /** Deletes up to 100 messages in one call. */
    deleteMessages(chatId: string, messageIds: number[]) {
      return call<boolean>("deleteMessages", { chat_id: chatId, message_ids: messageIds });
    },
  };
}

export type TelegramClient = ReturnType<typeof createTelegramClient>;
