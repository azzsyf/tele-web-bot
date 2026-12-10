import { webhookCallback } from "grammy";
import { loadConfig } from "../src/config.js";
import { createBot } from "../src/bot.js";

const config = loadConfig();
const bot = createBot(config);

const handleUpdate = webhookCallback(bot, "std/http", {
  timeoutMilliseconds: 55_000,
  onTimeout: "return",
});

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);

  if (url.searchParams.get("setup") === "1") {
    const webhookTarget = `${url.origin}/api/webhook`;
    const res = await fetch(
      `https://api.telegram.org/bot${config.telegramBotToken}/setWebhook`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: webhookTarget,
          drop_pending_updates: true,
        }),
      }
    );
    const data = await res.json();
    return Response.json({
      webhookTarget,
      telegramResponse: data,
    });
  }

  return Response.json({
    ok: true,
    service: "tele-web-bot",
    message: "Telegram webhook endpoint is active",
  });
}

export async function POST(request: Request): Promise<Response> {
  try {
    return await handleUpdate(request);
  } catch (error) {
    console.error("Webhook handler error:", error);
    return new Response("OK", { status: 200 });
  }
}
