export interface AppConfig {
  telegramBotToken: string;
  uiuxBotToken?: string;
  googleApiKey?: string;
  aiGatewayApiKey?: string;
  aiModel?: string;
  vercelToken: string;
  vercelTeamId?: string;
  vercelTeamSlug?: string;
  allowedTelegramIds: Set<number>;
  webhookUrl?: string;
}

export function loadConfig(): AppConfig {
  const telegramBotToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || "";
  const uiuxBotToken = process.env.UIUX_BOT_TOKEN?.trim() || undefined;
  const googleApiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() || undefined;
  const aiGatewayApiKey = process.env.AI_GATEWAY_API_KEY?.trim() || undefined;
  const aiModel = process.env.AI_MODEL?.trim() || undefined;
  const vercelToken =
    process.env.DEPLOY_VERCEL_TOKEN?.trim() ||
    process.env.VERCEL_TOKEN?.trim() ||
    "";
  const vercelTeamId =
    process.env.DEPLOY_VERCEL_TEAM_ID?.trim() ||
    process.env.VERCEL_TEAM_ID?.trim() ||
    undefined;
  const vercelTeamSlug =
    process.env.DEPLOY_VERCEL_TEAM_SLUG?.trim() || undefined;
  const webhookUrl = process.env.WEBHOOK_URL?.trim() || undefined;

  const rawAllowed = process.env.ALLOWED_TELEGRAM_IDS?.trim() || "";
  const allowedTelegramIds = new Set<number>(
    rawAllowed
      .split(",")
      .map((id) => Number(id.trim()))
      .filter((id) => Number.isFinite(id) && id > 0)
  );

  return {
    telegramBotToken,
    uiuxBotToken,
    googleApiKey,
    aiGatewayApiKey,
    aiModel,
    vercelToken,
    vercelTeamId,
    vercelTeamSlug,
    allowedTelegramIds,
    webhookUrl,
  };
}

export function validateConfig(config: AppConfig): string[] {
  const missing: string[] = [];
  if (!config.telegramBotToken) {
    missing.push("TELEGRAM_BOT_TOKEN");
  }
  if (!config.googleApiKey && !config.aiGatewayApiKey) {
    missing.push("GOOGLE_GENERATIVE_AI_API_KEY (atau AI_GATEWAY_API_KEY)");
  }
  if (!config.vercelToken) {
    missing.push("DEPLOY_VERCEL_TOKEN");
  }
  return missing;
}
