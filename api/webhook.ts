import { webhookCallback } from "grammy";
import { loadConfig } from "../src/config.js";
import { createBot } from "../src/bot.js";

const config = loadConfig();
const bot = createBot(config);

const handleUpdate = webhookCallback(bot, "std/http", {
  timeoutMilliseconds: 55_000,
  onTimeout: "return",
});

export async function GET(): Promise<Response> {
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
