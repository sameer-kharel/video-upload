import { TEST_BOT_TOKEN, TEST_CHAT_ID } from "./helpers/constants";

// Tests never touch the network or real secrets: Telegram is faked at the fetch
// boundary and the database is in-memory PGlite. 1 MB chunks keep files small.
process.env.TELEGRAM_BOT_TOKEN = TEST_BOT_TOKEN;
process.env.TELEGRAM_CHAT_ID = TEST_CHAT_ID;
process.env.UPLOAD_CHUNK_MB = "1";
process.env.MAX_UPLOAD_MB = "10";
