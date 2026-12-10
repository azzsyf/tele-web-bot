import { Bot, InlineKeyboard, type Context } from "grammy";
import type { AppConfig } from "./config.js";
import {
  formatDesignSpecHtml,
  generateDesignSpec,
  reviseDesignSpec,
} from "./designer.js";
import { generateWebsite, reviseWebsite } from "./generator.js";
import { deployToVercel } from "./vercel.js";
import {
  getDesignById,
  getUserState,
  isPersistentStorageEnabled,
  saveDesignToHistory,
  saveSiteToHistory,
} from "./storage.js";

const activeDesignChats = new Map<number, number>();
const LOCK_TTL_MS = 60_000;

function isBusy(chatId: number): boolean {
  const ts = activeDesignChats.get(chatId);
  if (!ts) return false;
  if (Date.now() - ts > LOCK_TTL_MS) {
    activeDesignChats.delete(chatId);
    return false;
  }
  return true;
}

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

export function createUiUxBot(config: AppConfig): Bot {
  if (!config.uiuxBotToken) {
    throw new Error("UIUX_BOT_TOKEN wajib diisi untuk Bot UI/UX.");
  }

  const bot = new Bot(config.uiuxBotToken);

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
    "🎨 <b>Halo! Saya Bot UI/UX Designer (Terhubung ke WebDevKu).</b>",
    "",
    "Kirim ide websitemu, nanti saya rancang konsep UI/UX lengkap (palet warna hex, font, layout tiap section, interaksi). Kalau sudah cocok, tinggal klik <b>🚀 Kirim ke WebDevKu &amp; Deploy</b>!",
    "",
    "<b>Perintah tersedia:</b>",
    "• <code>/desain &lt;ide website&gt;</code> — Rancang konsep UI/UX baru",
    "• <code>/revisi_desain &lt;perubahan&gt;</code> — Ubah warna/layout konsep terakhir",
    "• <code>/riwayat_desain</code> — Lihat daftar konsep desain tersimpan",
    "• <code>/status</code> — Cek koneksi ke WebDevKu &amp; database",
    "• Atau langsung kirim ide website sebagai pesan teks biasa!",
  ].join("\n");

  bot.command("start", (ctx) => ctx.reply(helpMessage, { parse_mode: "HTML" }));
  bot.command("help", (ctx) => ctx.reply(helpMessage, { parse_mode: "HTML" }));

  bot.command("status", async (ctx) => {
    const chatId = ctx.chat?.id;
    const state = chatId ? await getUserState(chatId) : { sites: [], designs: [] };
    const hasAi = Boolean(config.googleApiKey || config.aiGatewayApiKey);
    const hasWebDev = Boolean(config.telegramBotToken && config.vercelToken);

    await ctx.reply(
      [
        "🎨 <b>Status Bot UI/UX Designer</b>",
        `• AI Engine: <code>${hasAi ? "Aktif" : "Belum diatur"}</code>`,
        `• Koneksi ke WebDevKu + Vercel: <code>${hasWebDev ? "Terhubung" : "Belum lengkap"}</code>`,
        `• Database Shared: <code>${isPersistentStorageEnabled() ? "Vercel Blob (Private)" : "Local JSON"}</code>`,
        `• Konsep Desain Tersimpan: <code>${state.designs.length}</code>`,
        `• Website di WebDevKu: <code>${state.sites.length}</code>`,
      ].join("\n"),
      { parse_mode: "HTML" }
    );
  });

  bot.command("riwayat_desain", async (ctx) => {
    const chatId = ctx.chat?.id;
    if (!chatId) return;

    const state = await getUserState(chatId);
    if (state.designs.length === 0) {
      await ctx.reply(
        "📭 Belum ada konsep desain tersimpan. Kirim <code>/desain &lt;ide website&gt;</code> untuk mulai!",
        { parse_mode: "HTML" }
      );
      return;
    }

    const lines = ["🎨 <b>Riwayat Konsep UI/UX Kamu:</b>", ""];
    const keyboard = new InlineKeyboard();

    state.designs.slice(0, 8).forEach((item, i) => {
      lines.push(
        `${i + 1}. <b>${escapeHtml(item.spec.conceptName)}</b>`,
        `   ✨ ${escapeHtml(item.spec.visualStyle)} | 🎨 ${escapeHtml(item.spec.colorPalette.primary)}`,
        ""
      );
      keyboard
        .text(
          `🚀 Deploy: ${item.spec.conceptName.slice(0, 26)}`,
          `deploy_design:${item.id}`
        )
        .row();
    });

    await ctx.reply(lines.join("\n"), {
      parse_mode: "HTML",
      reply_markup: keyboard,
    });
  });

  async function handleDesign(
    ctx: Context,
    prompt: string,
    isRevision: boolean
  ) {
    const chatId = ctx.chat?.id;
    if (!chatId) return;

    if (!config.googleApiKey && !config.aiGatewayApiKey) {
      await ctx.reply("⚠️ API Key AI belum diatur di server Vercel.");
      return;
    }

    if (isBusy(chatId)) {
      await ctx.reply("⏳ Sedang merancang desain sebelumnya. Tunggu sebentar ya!");
      return;
    }

    const prevDesign = isRevision ? await getDesignById(chatId) : undefined;
    if (isRevision && !prevDesign) {
      await ctx.reply(
        "ℹ️ Belum ada konsep desain sebelumnya. Kirim <code>/desain &lt;ide website&gt;</code> dulu ya!",
        { parse_mode: "HTML" }
      );
      return;
    }

    activeDesignChats.set(chatId, Date.now());
    const statusMsg = await ctx.reply(
      isRevision
        ? "🎨 Sedang merevisi konsep UI/UX sesuai masukanmu..."
        : "🎨 Sedang merancang palet warna, tipografi, dan struktur UI/UX..."
    );

    try {
      const onModelTry = async (modelId: string, attemptIndex: number) => {
        if (attemptIndex === 0) return;
        try {
          await ctx.api.editMessageText(
            chatId,
            statusMsg.message_id,
            `⚡ Model utama sibuk/lambat, otomatis pindah ke <code>${escapeHtml(modelId)}</code>...`,
            { parse_mode: "HTML" }
          );
        } catch {
          // Ignore edit error
        }
      };

      const spec =
        isRevision && prevDesign
          ? await reviseDesignSpec(prevDesign.spec, prompt, config, onModelTry)
          : await generateDesignSpec(prompt, config, onModelTry);

      const saved = await saveDesignToHistory(
        chatId,
        spec,
        prevDesign?.targetProjectName
      );

      const keyboard = new InlineKeyboard()
        .text("🚀 Kirim ke WebDevKu & Deploy", `deploy_design:${saved.id}`)
        .row()
        .text("📚 Riwayat Desain", "uiux:history");

      const rawFormatted = [
        formatDesignSpecHtml(spec),
        "",
        "💡 Mau ubah warna/layout dulu? Ketik <code>/revisi_desain &lt;perubahan&gt;</code>",
        "Atau langsung klik tombol di bawah untuk menyerahkan desain ini ke <b>WebDevKu</b>!",
      ].join("\n");

      const formatted =
        rawFormatted.length > 3950
          ? `${rawFormatted.slice(0, 3900)}\n...`
          : rawFormatted;

      await ctx.api.editMessageText(chatId, statusMsg.message_id, formatted, {
        parse_mode: "HTML",
        reply_markup: keyboard,
      });
    } catch (error) {
      console.error("[UIUX Bot] handleDesign error:", error);
      const msg =
        error instanceof Error
          ? error.message.slice(0, 500)
          : "Terjadi kesalahan saat merancang desain.";
      try {
        await ctx.api.editMessageText(
          chatId,
          statusMsg.message_id,
          `❌ <b>Gagal merancang UI/UX:</b> ${escapeHtml(msg)}`,
          { parse_mode: "HTML" }
        );
      } catch {
        await ctx.reply(`❌ Gagal merancang UI/UX: ${msg}`);
      }
    } finally {
      activeDesignChats.delete(chatId);
    }
  }

  bot.callbackQuery("uiux:history", async (ctx) => {
    await ctx.answerCallbackQuery();
    const chatId = ctx.chat?.id;
    if (!chatId) return;
    const state = await getUserState(chatId);
    if (state.designs.length === 0) {
      await ctx.reply("📭 Belum ada konsep desain tersimpan.");
      return;
    }
    const keyboard = new InlineKeyboard();
    state.designs.slice(0, 6).forEach((item) => {
      keyboard
        .text(
          `🚀 Deploy: ${item.spec.conceptName.slice(0, 26)}`,
          `deploy_design:${item.id}`
        )
        .row();
    });
    await ctx.reply("📚 Pilih konsep desain yang ingin dikirim ke WebDevKu:", {
      reply_markup: keyboard,
    });
  });

  bot.callbackQuery(/^deploy_design:(.+)$/, async (ctx) => {
    const chatId = ctx.chat?.id;
    const designId = ctx.match[1];
    await ctx.answerCallbackQuery({
      text: "🚀 Mengirim spesifikasi desain ke WebDevKu...",
    });
    if (!chatId) return;

    if (!config.vercelToken) {
      await ctx.reply("⚠️ DEPLOY_VERCEL_TOKEN belum diatur di Vercel.");
      return;
    }

    if (isBusy(chatId)) {
      await ctx.reply("⏳ Masih ada proses yang berjalan. Tunggu sebentar ya!");
      return;
    }

    const savedDesign = await getDesignById(chatId, designId);
    if (!savedDesign) {
      await ctx.reply("❌ Konsep desain tidak ditemukan di riwayat.");
      return;
    }

    activeDesignChats.set(chatId, Date.now());
    const statusMsg = await ctx.reply(
      `🤝 <b>Mengirim desain "${escapeHtml(savedDesign.spec.conceptName)}" ke WebDevKu...</b>\n✨ Sedang membangun kode HTML + Tailwind + JS sesuai Design Spec...`,
      { parse_mode: "HTML" }
    );

    const updateStatus = async (text: string, markup?: InlineKeyboard) => {
      try {
        await ctx.api.editMessageText(chatId, statusMsg.message_id, text, {
          parse_mode: "HTML",
          reply_markup: markup,
        });
      } catch {
        // Ignore edit failure
      }
    };

    try {
      const state = await getUserState(chatId);
      const existingSite = savedDesign.targetProjectName
        ? state.sites.find((s) => s.projectName === savedDesign.targetProjectName)
        : undefined;

      const buildBrief = [
        `Implementasikan spesifikasi UI/UX berikut secara akurat dan detail:`,
        `Konsep: ${savedDesign.spec.conceptName}`,
        `Gaya Visual: ${savedDesign.spec.visualStyle}`,
        `Palet Warna: Primary ${savedDesign.spec.colorPalette.primary}, Secondary ${savedDesign.spec.colorPalette.secondary}, Accent ${savedDesign.spec.colorPalette.accent}, Background ${savedDesign.spec.colorPalette.background}, Text ${savedDesign.spec.colorPalette.text}`,
        `Tipografi: Heading "${savedDesign.spec.typography.headingFont}", Body "${savedDesign.spec.typography.bodyFont}"`,
        `Brief Developer:\n${savedDesign.spec.developerPrompt}`,
      ].join("\n");

      const generated = existingSite
        ? await reviseWebsite(
            {
              projectName: existingSite.projectName,
              title: existingSite.title,
              summary: existingSite.summary,
              files: existingSite.files,
            },
            buildBrief,
            config
          )
        : await generateWebsite(buildBrief, config);

      await updateStatus(
        `🚀 Kode selesai dibuat oleh <b>WebDevKu</b> (${generated.files.length} file).\nSedang deploy ke Vercel...`
      );

      const deployed = await deployToVercel(
        generated.projectName,
        generated.files,
        config
      );

      const now = new Date().toISOString();
      await saveSiteToHistory(chatId, {
        projectName: deployed.projectName,
        title: generated.title,
        url: deployed.url,
        summary: generated.summary,
        files: generated.files,
        createdAt: existingSite?.createdAt || now,
        updatedAt: now,
      });

      const doneKeyboard = new InlineKeyboard().url(
        "🌐 Buka Website Live",
        deployed.url
      );

      await updateStatus(
        [
          `✅ <b>Desain berhasil dibangun &amp; di-deploy oleh WebDevKu!</b>`,
          "",
          `🎨 <b>Konsep:</b> ${escapeHtml(savedDesign.spec.conceptName)}`,
          `🌐 <b>URL Live:</b> ${escapeHtml(deployed.url)}`,
          `📦 <b>Project:</b> <code>${escapeHtml(deployed.projectName)}</code>`,
          "",
          `📝 <b>Ringkasan:</b> ${escapeHtml(generated.summary)}`,
          "",
          "💡 Website ini sudah tersimpan di <code>/riwayat</code> bot <b>WebDevKu</b> dan siap direvisi kapan saja!",
        ].join("\n"),
        doneKeyboard
      );

      // Sinkronkan notifikasi ke chat WebDevKu milik user yang sama (jika pernah /start WebDevKu)
      if (config.telegramBotToken) {
        try {
          const webDevBot = new Bot(config.telegramBotToken);
          await webDevBot.api.sendMessage(
            chatId,
            [
              `🤝 <b>Website baru diterima dari Bot UI/UX &amp; sudah live!</b>`,
              "",
              `🎨 <b>Konsep:</b> ${escapeHtml(savedDesign.spec.conceptName)}`,
              `🌐 <b>URL Live:</b> ${escapeHtml(deployed.url)}`,
              `📦 <b>Project:</b> <code>${escapeHtml(deployed.projectName)}</code>`,
              "",
              "Mau revisi kodenya? Langsung ketik <code>/revisi &lt;perubahan&gt;</code> di sini!",
            ].join("\n"),
            { parse_mode: "HTML", reply_markup: doneKeyboard }
          );
        } catch {
          // Abaikan jika user belum pernah memulai chat dengan WebDevKu
        }
      }
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : "Gagal membangun/deploy website.";
      await updateStatus(`❌ <b>Gagal:</b> ${escapeHtml(msg)}`);
    } finally {
      activeDesignChats.delete(chatId);
    }
  });

  bot.command("desain", async (ctx) => {
    const prompt = ctx.match?.trim();
    if (!prompt) {
      await ctx.reply(
        "Ketik ide websitenya setelah perintah, contoh:\n<code>/desain Landing page klinik gigi modern warna putih &amp; teal yang menenangkan</code>",
        { parse_mode: "HTML" }
      );
      return;
    }
    await handleDesign(ctx, prompt, false);
  });

  bot.command("revisi_desain", async (ctx) => {
    const instruction = ctx.match?.trim();
    if (!instruction) {
      await ctx.reply(
        "Ketik perubahan desainnya, contoh:\n<code>/revisi_desain Ubah jadi tema dark mode elegan dengan aksen emas</code>",
        { parse_mode: "HTML" }
      );
      return;
    }
    await handleDesign(ctx, instruction, true);
  });

  bot.on("message:text", async (ctx) => {
    const text = ctx.message.text.trim();
    if (text.startsWith("/")) return;
    if (text.length < 8) {
      await ctx.reply(
        "Jelaskan sedikit lebih detail ide desain websitenya, atau ketik /help."
      );
      return;
    }
    await handleDesign(ctx, text, false);
  });

  bot.catch((err) => {
    console.error("UI/UX Bot error:", err.error);
  });

  return bot;
}
