import { webhookCallback } from "grammy";
import { loadConfig } from "../src/config.js";
import { createBot } from "../src/bot.js";

const config = loadConfig();
const bot = createBot(config);

export default webhookCallback(bot, "http");
