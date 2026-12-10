import "dotenv/config";
import { loadConfig } from "./config.js";

async function main() {
  const config = loadConfig();
  if (!config.telegramBotToken) {
    console.error("Error: TELEGRAM_BOT_TOKEN belum diisi di .env");
    process.exit(1);
  }
  if (!config.webhookUrl) {
    console.error(
      "Error: WEBHOOK_URL belum diisi di .env (contoh: https://tele-web-bot.vercel.app)"
    );
    process.exit(1);
  }

  const endpoint = `${config.webhookUrl.replace(/\/+$/, "")}/api/webhook`;
  const res = await fetch(
    `https://api.telegram.org/bot${config.telegramBotToken}/setWebhook`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: endpoint }),
    }
  );

  const data = await res.json();
  console.log("Hasil setWebhook:", JSON.stringify(data, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
