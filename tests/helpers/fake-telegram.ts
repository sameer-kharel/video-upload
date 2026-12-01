// An in-memory Telegram Bot API, installed as global `fetch`. It speaks the real
// wire format (multipart sendDocument, JSON getFile, /file/bot<token>/<path>), so
// the app's real Telegram client code runs unchanged against it.

export type SentDocument = {
  chatId: string;
  fileName: string;
  caption: string | null;
  bytes: Uint8Array;
  fileId: string;
};

const API_ORIGIN = "https://api.telegram.org";

export function createFakeTelegram(token: string) {
  const files = new Map<string, Uint8Array>();
  const sentDocuments: SentDocument[] = [];
  const deletedMessages: { chatId: string; messageId: number }[] = [];
  let counter = 0;
  let rateLimitNextSend: number | null = null;

  const fail = (status: number, description: string, parameters?: Record<string, number>) =>
    Response.json({ ok: false, error_code: status, description, parameters }, { status });

  function storeFile(bytes: Uint8Array): string {
    counter += 1;
    const fileId = `file-${counter}`;
    files.set(fileId, bytes);
    return fileId;
  }

  async function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.origin !== API_ORIGIN) throw new Error(`Unexpected network request to ${url.origin}`);

    const download = /^\/file\/bot([^/]+)\/documents\/(.+)$/.exec(url.pathname);
    if (download) {
      if (download[1] !== token) return new Response("Unauthorized", { status: 401 });
      const bytes = files.get(decodeURIComponent(download[2]));
      return bytes ? new Response(bytes.slice()) : new Response("Not Found", { status: 404 });
    }

    const api = /^\/bot([^/]+)\/(\w+)$/.exec(url.pathname);
    if (!api || api[1] !== token) return fail(401, "Unauthorized");

    switch (api[2]) {
      case "sendDocument": {
        if (rateLimitNextSend !== null) {
          const retryAfter = rateLimitNextSend;
          rateLimitNextSend = null;
          return fail(429, `Too Many Requests: retry after ${retryAfter}`, { retry_after: retryAfter });
        }
        const form = await request.formData();
        const document = form.get("document");
        if (!(document instanceof File)) return fail(400, "Bad Request: there is no document in the request");
        const bytes = new Uint8Array(await document.arrayBuffer());
        const fileId = storeFile(bytes);
        counter += 1;
        sentDocuments.push({
          chatId: String(form.get("chat_id")),
          fileName: document.name,
          caption: typeof form.get("caption") === "string" ? (form.get("caption") as string) : null,
          bytes,
          fileId,
        });
        return Response.json({
          ok: true,
          result: {
            message_id: counter,
            chat: { id: Number(form.get("chat_id")), type: "supergroup" },
            document: { file_id: fileId, file_unique_id: `unique-${fileId}`, file_size: bytes.byteLength },
          },
        });
      }
      case "getFile": {
        const { file_id: fileId } = (await request.json()) as { file_id: string };
        if (!files.has(fileId)) return fail(400, "Bad Request: invalid file_id");
        return Response.json({ ok: true, result: { file_id: fileId, file_path: `documents/${fileId}` } });
      }
      case "deleteMessages": {
        const { chat_id: chatId, message_ids: ids } = (await request.json()) as { chat_id: string; message_ids: number[] };
        if (ids.length < 1 || ids.length > 100) return fail(400, "Bad Request: message_ids must have 1-100 items");
        for (const messageId of ids) deletedMessages.push({ chatId: String(chatId), messageId });
        return Response.json({ ok: true, result: true });
      }
      default:
        return fail(404, `Not Found: method ${api[2]} isn't faked`);
    }
  }

  return {
    fetch: fakeFetch,
    sentDocuments,
    deletedMessages,
    /** Put bytes in storage directly (for seeding) and get their file_id. */
    storeFile,
    /** Make the next sendDocument fail with 429 and this retry_after. */
    rateLimitNextSend(seconds: number) {
      rateLimitNextSend = seconds;
    },
  };
}
