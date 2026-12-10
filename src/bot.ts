import { Bot, type Context } from "grammy";
import type { AppConfig } from "./config.js";
import { validateConfig } from "./config.js";
import {
  generateWebsite,
  reviseWebsite,
  type GeneratedWebsite,
} from "./generator.js";
import { deployToVercel } from "./vercel.js";

const lastWebsiteByChat = new Map<number, GeneratedWebsite>();
const activeChats = new Set<number>();

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function isAuthorized(ctx: Context, config: AppConfig): boolean {
  if (config.allowedTelegramIds.size === 0) return true;
  const userId = ctx.from?.id;
  return Boolean(userId && config.allowedTelegramIds.has(userId));
}

export function createBot(config: AppConfig): Bot {
  if (!config.telegramBotToken) {
    throw new Error("TELEGRAM_BOT_TOKEN wajib diisi.");
  }

  const bot = new Bot(config.telegramBotToken);

  bot.use(async (ctx, next) => {
    if (!isAuthorized(ctx, config)) {
      await ctx.reply(
        "⛔ Maaf, kamu tidak memiliki izin untuk menggunakan bot ini."
      );
      return;
    }
    await next();
  });

  const helpMessage = [
    "👋 <b>Halo! Saya Bot Pembuat Website + Auto-Deploy Vercel.</b>",
    "",
    "Kirim saja deskripsi website yang kamu inginkan, nanti saya buatkan kodenya dan langsung saya deploy ke Vercel!",
    "",
    "<b>Perintah tersedia:</b>",
    "• <code>/buat &lt;prompt&gt;</code> — Buat website baru &amp; deploy ke Vercel",
    "• <code>/revisi &lt;perubahan&gt;</code> — Revisi website terakhir &amp; re-deploy",
    "• <code>/status</code> — Cek status konfigurasi bot",
    "• Atau langsung kirim pesan teks biasa tanpa perintah!",
    "",
    "<b>Contoh:</b>",
    "<code>/buat Landing page kedai kopi modern tema dark espresso dengan menu, harga, jam buka, dan tombol pesan WhatsApp</code>",
  ].join("\n");

  bot.command("start", (ctx) => ctx.reply(helpMessage, { parse_mode: "HTML" }));
  bot.command("help", (ctx) => ctx.reply(helpMessage, { parse_mode: "HTML" }));

  bot.command("status", async (ctx) => {
    const missing = validateConfig(config);
    const provider = config.aiGatewayApiKey
      ? `Vercel AI Gateway (${config.aiModel || "google/gemini-2.5-flash"})`
      : `Google Gemini (${config.aiModel || "gemini-2.5-flash"})`;

    if (missing.length > 0) {
      await ctx.reply(
        `⚠️ Konfigurasi belum lengkap:\n- ${missing.join("\n- ")}`
      );
      return;
    }

    await ctx.reply(
      [
        "✅ <b>Bot siap digunakan!</b>",
        `• AI Provider: <code>${escapeHtml(provider)}</code>`,
        `• Vercel Deploy: <code>Terhubung</code>`,
        `• Batas User: <code>${
          config.allowedTelegramIds.size > 0
            ? `${config.allowedTelegramIds.size} user`
            : "Publik"
        }</code>`,
      ].join("\n"),
      { parse_mode: "HTML" }
    );
  });

  async function handleBuild(ctx: Context, prompt: string, isRevision: boolean) {
    const chatId = ctx.chat?.id;
    if (!chatId) return;

    const missing = validateConfig(config);
    if (missing.length > 0) {
      await ctx.reply(
        `⚠️ Konfigurasi server belum lengkap: ${missing.join(", ")}`
      );
      return;
    }

    if (activeChats.has(chatId)) {
      await ctx.reply(
        "⏳ Masih ada proses pembuatan website yang berjalan. Tunggu sebentar ya!"
      );
      return;
    }

    const previous = isRevision ? lastWebsiteByChat.get(chatId) : undefined;
    if (isRevision && !previous) {
      await ctx.reply(
        "ℹ️ Belum ada website sebelumnya di sesi ini. Gunakan <code>/buat &lt;prompt&gt;</code> dulu ya!",
        { parse_mode: "HTML" }
      );
      return;
    }

    activeChats.add(chatId);
    const statusMsg = await ctx.reply(
      isRevision
        ? "🛠️ Sedang merevisi kode website sesuai instruksimu..."
        : "✨ Sedang merancang & membuat kode website dengan AI..."
    );

    const updateStatus = async (text: string) => {
      try {
        await ctx.api.editMessageText(chatId, statusMsg.message_id, text, {
          parse_mode: "HTML",
        });
      } catch {
        // Ignore if message text is unchanged or edit fails
      }
    };

    try {
      const generated =
        isRevision && previous
          ? await reviseWebsite(previous, prompt, config)
          : await generateWebsite(prompt, config);

      await updateStatus(
        `🚀 Kode selesai dibuat (<b>${generated.files.length} file</b>).\nSedang deploy ke Vercel...`
      );

      const deployed = await deployToVercel(
        generated.projectName,
        generated.files,
        config
      );

      lastWebsiteByChat.set(chatId, {
        ...generated,
        projectName: deployed.projectName,
      });

      const fileList = generated.files.map((f) => f.path).join(", ");
      await updateStatus(
        [
          `✅ <b>Website berhasil ${isRevision ? "direvisi" : "dibuat"} &amp; live!</b>`,
          "",
          `🌐 <b>URL Live:</b> ${escapeHtml(deployed.url)}`,
          `📦 <b>Project:</b> <code>${escapeHtml(deployed.projectName)}</code>`,
          `📄 <b>File:</b> <code>${escapeHtml(fileList)}</code>`,
          "",
          `📝 <b>Ringkasan:</b> ${escapeHtml(generated.summary)}`,
          "",
          "💡 Mau ubah sesuatu? Balas dengan <code>/revisi &lt;perubahan&gt;</code>",
        ].join("\n")
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Terjadi kesalahan tidak dikenal.";
      await updateStatus(`❌ <b>Gagal:</b> ${escapeHtml(message)}`);
    } finally {
      activeChats.delete(chatId);
    }
  }

  bot.command("buat", async (ctx) => {
    const prompt = ctx.match?.trim();
    if (!prompt) {
      await ctx.reply(
        "Ketik deskripsi websitenya setelah perintah, contoh:\n<code>/buat Landing page jasa fotografi pernikahan elegan</code>",
        { parse_mode: "HTML" }
      );
      return;
    }
    await handleBuild(ctx, prompt, false);
  });

  bot.command("revisi", async (ctx) => {
    const instruction = ctx.match?.trim();
    if (!instruction) {
      await ctx.reply(
        "Ketik perubahan yang diinginkan, contoh:\n<code>/revisi Ubah warna tema jadi biru navy dan tambah section FAQ</code>",
        { parse_mode: "HTML" }
      );
      return;
    }
    await handleBuild(ctx, instruction, true);
  });

  bot.on("message:text", async (ctx) => {
    const text = ctx.message.text.trim();
    if (text.startsWith("/")) return;
    if (text.length < 8) {
      await ctx.reply(
        "Deskripsinya terlalu singkat. Jelaskan sedikit lebih detail website yang ingin dibuat, atau ketik /help."
      );
      return;
    }
    await handleBuild(ctx, text, false);
  });

  bot.catch((err) => {
    console.error("Bot error:", err.error);
  });

  return bot;
}
