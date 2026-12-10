import "dotenv/config";
import { loadConfig, validateConfig } from "./config.js";
import { createBot } from "./bot.js";

const config = loadConfig();
const missing = validateConfig(config);

if (missing.length > 0) {
  console.error("Environment variable belum lengkap:");
  for (const key of missing) {
    console.error(`  - ${key}`);
  }
  console.error("\nSalin .env.example menjadi .env lalu isi token yang diperlukan.");
  process.exit(1);
}

const bot = createBot(config);

console.log("🤖 Bot Telegram pembuat website sedang berjalan (mode long-polling)...");
bot.start({
  onStart: (botInfo) => {
    console.log(`✅ Terhubung sebagai @${botInfo.username}`);
  },
});
