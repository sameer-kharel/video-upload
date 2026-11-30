// Checks the Telegram setup: the bot token, the group id, and that the bot can
// upload, download and delete in the group.   Run: npm run telegram:check
import { createTelegramClient, TelegramError } from "../src/lib/telegram";

function ok(message: string) {
  console.log(`✓ ${message}`);
}

function fail(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(1);
}

async function main() {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // No .env.local: use the current environment.
  }

  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token) fail("TELEGRAM_BOT_TOKEN is not set. Create a bot with @BotFather and add the token to .env.local.");

  const tg = createTelegramClient({ token, timeoutMs: 20_000 });

  const me = await tg.getMe();
  ok(`Bot token works: @${me.username ?? me.first_name}`);

  if (!chatId) {
    console.log("\nTELEGRAM_CHAT_ID is empty, so here are the groups the bot has seen recently:");
    const chats = new Map<number, string>();
    for (const update of await tg.getUpdates()) {
      const chat = update.message?.chat ?? update.my_chat_member?.chat ?? update.channel_post?.chat;
      if (chat && chat.type !== "private") chats.set(chat.id, chat.title ?? chat.username ?? "(no title)");
    }
    if (chats.size === 0) {
      console.log(`  (none yet) In your group, send /start@${me.username ?? "your_bot"} and run this again.`);
    } else {
      for (const [id, title] of chats) console.log(`  ${title}  →  TELEGRAM_CHAT_ID=${id}`);
      console.log("\nCopy the right line into .env.local, then run this again.");
    }
    return;
  }

  const chat = await tg.getChat(chatId);
  ok(`Group found: ${chat.title ?? chat.id} (${chat.type})`);

  const sample = new TextEncoder().encode(`VidShare storage check ${new Date().toISOString()}\n`);
  const stored = await tg.sendDocument({
    chatId,
    data: sample.slice().buffer,
    fileName: "vidshare-check.txt",
    caption: "VidShare storage check (safe to delete)",
  });
  ok("The bot can upload files to the group");

  const roundTrip = await tg.downloadDocument(stored.fileId);
  if (Buffer.compare(Buffer.from(roundTrip), Buffer.from(sample)) !== 0) {
    fail("The downloaded file didn't match what was uploaded.");
  }
  ok("The bot can download files back");

  try {
    await tg.deleteMessage(chatId, stored.messageId);
    ok("Test message deleted");
  } catch (error) {
    console.log(
      `! Couldn't delete the test message. Make the bot an admin with "Delete messages". (${
        error instanceof Error ? error.message : error
      })`,
    );
  }

  console.log("\nAll good: Telegram storage is ready.");
}

main().catch((error: unknown) => {
  if (error instanceof TelegramError) {
    if (error.migrateToChatId) {
      fail(`This group became a supergroup. Set TELEGRAM_CHAT_ID=${error.migrateToChatId} in .env.local.`);
    }
    if (error.status === 401) fail("Telegram rejected the bot token. Copy it again from @BotFather.");
    if (error.status === 400 || error.status === 403) {
      fail(`${error.message}. Check TELEGRAM_CHAT_ID, and that the bot is a member (ideally an admin) of the group.`);
    }
    fail(error.message);
  }
  fail(error instanceof Error ? error.message : String(error));
});
