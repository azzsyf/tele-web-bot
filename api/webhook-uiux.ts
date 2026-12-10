import { webhookCallback } from "grammy";
import { loadConfig } from "../src/config.js";
import { createUiUxBot } from "../src/uiux-bot.js";

const config = loadConfig();
const cachedHandler = config.uiuxBotToken
  ? webhookCallback(createUiUxBot(config), "std/http", {
      timeoutMilliseconds: 55_000,
      onTimeout: "return",
    })
  : null;

export async function GET(request: Request): Promise<Response> {
  if (!config.uiuxBotToken) {
    return Response.json(
      {
        ok: false,
        error: "UIUX_BOT_TOKEN belum diatur di Environment Variables Vercel.",
      },
      { status: 500 }
    );
  }

  const url = new URL(request.url);
  if (url.searchParams.get("setup") === "1") {
    const webhookTarget = `${url.origin}/api/webhook-uiux`;
    const res = await fetch(
      `https://api.telegram.org/bot${config.uiuxBotToken}/setWebhook`,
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
    service: "tele-web-bot-uiux",
    message: "UI/UX Designer Telegram webhook endpoint is active",
  });
}

export async function POST(request: Request): Promise<Response> {
  if (!cachedHandler) {
    console.error("UIUX_BOT_TOKEN belum diatur di Vercel.");
    return new Response("OK", { status: 200 });
  }
  try {
    return await cachedHandler(request);
  } catch (error) {
    console.error("UI/UX webhook handler error:", error);
    return new Response("OK", { status: 200 });
  }
}
