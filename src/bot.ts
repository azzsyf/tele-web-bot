import { Bot, InlineKeyboard, type Context } from "grammy";
import type { AppConfig } from "./config.js";
import { validateConfig } from "./config.js";
import { generateWebsite, reviseWebsite } from "./generator.js";
import { deployToVercel } from "./vercel.js";
import { WEBSITE_TEMPLATES, getTemplateById } from "./templates.js";
import {
  formatDesignSpecHtml,
  generateRedesignSpec,
} from "./designer.js";
import {
  getActiveSite,
  getDesignById,
  getUserState,
  isPersistentStorageEnabled,
  saveDesignToHistory,
  saveSiteToHistory,
  setActiveProject,
  setSelectedTemplate,
} from "./storage.js";

const activeChats = new Map<number, number>();
const ACTIVE_LOCK_TTL_MS = 60_000;

function isChatBusy(chatId: number): boolean {
  const startedAt = activeChats.get(chatId);
  if (!startedAt) return false;
  if (Date.now() - startedAt > ACTIVE_LOCK_TTL_MS) {
    activeChats.delete(chatId);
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

function buildTemplateKeyboard(): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  WEBSITE_TEMPLATES.forEach((tpl, index) => {
    keyboard.text(tpl.label, `tpl:${tpl.id}`);
    if (index % 2 === 1) {
      keyboard.row();
    }
  });
  if (WEBSITE_TEMPLATES.length % 2 === 1) {
    keyboard.row();
  }
  keyboard.text("✨ Bebas (Tanpa Template)", "tpl:none");
  return keyboard;
}

function formatDateWib(iso: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Jakarta",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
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
    "Kirim saja deskripsi website yang kamu inginkan atau pilih template siap pakai, nanti saya buatkan kodenya dan langsung saya deploy ke Vercel!",
    "",
    "<b>Perintah tersedia:</b>",
    "• <code>/template</code> — Pilih template (Portofolio, Undangan Digital, Link-in-Bio, dll.)",
    "• <code>/buat &lt;prompt&gt;</code> — Buat website baru &amp; deploy ke Vercel",
    "• <code>/revisi &lt;perubahan&gt;</code> — Revisi website aktif &amp; re-deploy",
    "• <code>/riwayat</code> — Lihat daftar website yang pernah dibuat &amp; pilih untuk revisi",
    "• <code>/status</code> — Cek status konfigurasi bot &amp; database",
    "• Atau langsung kirim pesan teks biasa tanpa perintah!",
  ].join("\n");

  const startKeyboard = new InlineKeyboard()
    .text("🎨 Pilih Template", "open:templates")
    .text("📚 Riwayat Web Saya", "open:history");

  bot.command("start", (ctx) =>
    ctx.reply(helpMessage, {
      parse_mode: "HTML",
      reply_markup: startKeyboard,
    })
  );
  bot.command("help", (ctx) =>
    ctx.reply(helpMessage, {
      parse_mode: "HTML",
      reply_markup: startKeyboard,
    })
  );

  async function sendTemplateMenu(ctx: Context) {
    await ctx.reply(
      "🎨 <b>Pilih Template Website:</b>\nSetelah memilih template, kirim detail website yang kamu inginkan.",
      {
        parse_mode: "HTML",
        reply_markup: buildTemplateKeyboard(),
      }
    );
  }

  async function sendHistoryMenu(ctx: Context) {
    const chatId = ctx.chat?.id;
    if (!chatId) return;

    const state = await getUserState(chatId);
    if (state.sites.length === 0) {
      await ctx.reply(
        "📭 Kamu belum punya riwayat website.\nGunakan <code>/template</code> atau <code>/buat &lt;prompt&gt;</code> untuk membuat website pertamamu!",
        {
          parse_mode: "HTML",
          reply_markup: new InlineKeyboard().text(
            "🎨 Pilih Template",
            "open:templates"
          ),
        }
      );
      return;
    }

    const lines = ["📚 <b>Riwayat Website Kamu:</b>", ""];
    const keyboard = new InlineKeyboard();

    state.sites.slice(0, 10).forEach((site, idx) => {
      const isActive = site.projectName === state.activeProjectName;
      const tpl = getTemplateById(site.templateId);
      const badge = tpl ? ` • ${tpl.label}` : "";
      const activeMark = isActive ? " <i>(aktif untuk /revisi)</i>" : "";
      lines.push(
        `${idx + 1}. <b>${escapeHtml(site.title)}</b>${activeMark}`,
        `   🌐 ${escapeHtml(site.url)}`,
        `   🕒 ${formatDateWib(site.updatedAt)}${badge}`,
        ""
      );

      if (!isActive) {
        keyboard
          .text(`✏️ Revisi: ${site.projectName}`, `select:${site.projectName}`)
          .row();
      }
    });

    lines.push(
      "💡 Ketik <code>/revisi &lt;perubahan&gt;</code> untuk mengubah website yang aktif, atau klik tombol di bawah untuk pindah project."
    );

    await ctx.reply(lines.join("\n"), {
      parse_mode: "HTML",
      reply_markup: keyboard,
    });
  }

  bot.command("template", sendTemplateMenu);
  bot.command("templates", sendTemplateMenu);
  bot.command("riwayat", sendHistoryMenu);
  bot.command("history", sendHistoryMenu);

  bot.callbackQuery("open:templates", async (ctx) => {
    await ctx.answerCallbackQuery();
    await sendTemplateMenu(ctx);
  });

  bot.callbackQuery("open:history", async (ctx) => {
    await ctx.answerCallbackQuery();
    await sendHistoryMenu(ctx);
  });

  bot.callbackQuery(/^tpl:(.+)$/, async (ctx) => {
    const chatId = ctx.chat?.id;
    const tplId = ctx.match[1];
    await ctx.answerCallbackQuery();
    if (!chatId) return;

    if (tplId === "none") {
      await setSelectedTemplate(chatId, undefined);
      await ctx.reply(
        "✨ Mode <b>Bebas (Tanpa Template)</b> aktif. Langsung kirim deskripsi website yang kamu inginkan!",
        { parse_mode: "HTML" }
      );
      return;
    }

    const template = getTemplateById(tplId);
    if (!template) {
      await ctx.reply("Template tidak ditemukan.");
      return;
    }

    await setSelectedTemplate(chatId, template.id);
    await ctx.reply(
      [
        `✅ Template <b>${escapeHtml(template.label)}</b> dipilih!`,
        "",
        "Sekarang langsung balas pesan ini dengan detail website yang kamu mau.",
        "",
        "<b>Contoh:</b>",
        `<code>${escapeHtml(template.examplePrompt)}</code>`,
      ].join("\n"),
      { parse_mode: "HTML" }
    );
  });

  bot.callbackQuery(/^select:(.+)$/, async (ctx) => {
    const chatId = ctx.chat?.id;
    const projectName = ctx.match[1];
    await ctx.answerCallbackQuery();
    if (!chatId) return;

    const selected = await setActiveProject(chatId, projectName);
    if (!selected) {
      await ctx.reply("Project tidak ditemukan di riwayat kamu.");
      return;
    }

    await ctx.reply(
      [
        `✅ Project aktif untuk revisi dipindah ke <b>${escapeHtml(selected.title)}</b> (<code>${escapeHtml(selected.projectName)}</code>).`,
        `🌐 ${escapeHtml(selected.url)}`,
        "",
        "Kirim <code>/revisi &lt;perubahan&gt;</code> sekarang!",
      ].join("\n"),
      { parse_mode: "HTML" }
    );
  });

  bot.command("status", async (ctx) => {
    const chatId = ctx.chat?.id;
    const missing = validateConfig(config);
    const provider = config.aiGatewayApiKey
      ? `Vercel AI Gateway (${config.aiModel || "google/gemini-3.8-flash"})`
      : `Google Gemini (${config.aiModel || "gemini-3.8-flash"})`;
    const storageMode = isPersistentStorageEnabled()
      ? "Vercel Blob (Private, Permanen)"
      : "Local JSON File";

    if (missing.length > 0) {
      await ctx.reply(
        `⚠️ Konfigurasi belum lengkap:\n- ${missing.join("\n- ")}`
      );
      return;
    }

    const state = chatId ? await getUserState(chatId) : { sites: [] };

    await ctx.reply(
      [
        "✅ <b>Bot siap digunakan!</b>",
        `• AI Provider: <code>${escapeHtml(provider)}</code>`,
        `• Vercel Deploy: <code>Terhubung</code>`,
        `• Database Riwayat: <code>${escapeHtml(storageMode)}</code>`,
        `• Total Web Tersimpan: <code>${state.sites.length}</code>`,
        `• Batas User: <code>${
          config.allowedTelegramIds.size > 0
            ? `${config.allowedTelegramIds.size} user`
            : "Publik"
        }</code>`,
      ].join("\n"),
      { parse_mode: "HTML" }
    );
  });

  async function handleBuild(
    ctx: Context,
    prompt: string,
    isRevision: boolean
  ) {
    const chatId = ctx.chat?.id;
    if (!chatId) return;

    const missing = validateConfig(config);
    if (missing.length > 0) {
      await ctx.reply(
        `⚠️ Konfigurasi server belum lengkap: ${missing.join(", ")}`
      );
      return;
    }

    if (isChatBusy(chatId)) {
      await ctx.reply(
        "⏳ Masih ada proses pembuatan website yang berjalan. Tunggu sebentar ya!"
      );
      return;
    }

    const state = await getUserState(chatId);
    const previous = isRevision ? await getActiveSite(chatId) : undefined;

    if (isRevision && !previous) {
      await ctx.reply(
        "ℹ️ Belum ada website di riwayat kamu. Gunakan <code>/template</code> atau <code>/buat &lt;prompt&gt;</code> dulu ya!",
        { parse_mode: "HTML" }
      );
      return;
    }

    const selectedTemplate = !isRevision
      ? getTemplateById(state.selectedTemplateId)
      : getTemplateById(previous?.templateId);

    activeChats.set(chatId, Date.now());
    const statusMsg = await ctx.reply(
      isRevision
        ? `🛠️ Sedang merevisi <b>${escapeHtml(previous?.title || "website")}</b> sesuai instruksimu...`
        : selectedTemplate
          ? `✨ Sedang membuat website dengan template <b>${escapeHtml(selectedTemplate.label)}</b>...`
          : "✨ Sedang merancang & membuat kode website dengan AI...",
      { parse_mode: "HTML" }
    );

    const updateStatus = async (
      text: string,
      replyMarkup?: InlineKeyboard
    ) => {
      try {
        await ctx.api.editMessageText(chatId, statusMsg.message_id, text, {
          parse_mode: "HTML",
          reply_markup: replyMarkup,
        });
      } catch {
        // Ignore if message text is unchanged or edit fails
      }
    };

    try {
      const generated =
        isRevision && previous
          ? await reviseWebsite(
              {
                projectName: previous.projectName,
                title: previous.title,
                summary: previous.summary,
                files: previous.files,
              },
              prompt,
              config
            )
          : await generateWebsite(prompt, config, selectedTemplate);

      await updateStatus(
        `🚀 Kode selesai dibuat (<b>${generated.files.length} file</b>).\nSedang deploy ke Vercel...`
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
        templateId: selectedTemplate?.id,
        files: generated.files,
        createdAt: previous?.createdAt || now,
        updatedAt: now,
      });

      const fileList = generated.files.map((f) => f.path).join(", ");
      const templateLine = selectedTemplate
        ? `🎨 <b>Template:</b> ${escapeHtml(selectedTemplate.label)}`
        : null;

      const doneKeyboard = new InlineKeyboard()
        .url("🌐 Buka Website", deployed.url)
        .text("🎨 Minta Redesign UI/UX", `redesign:${deployed.projectName}`)
        .row()
        .text("🎨 Buat Lagi (Template)", "open:templates")
        .text("📚 Riwayat Web", "open:history");

      await updateStatus(
        [
          `✅ <b>Website berhasil ${isRevision ? "direvisi" : "dibuat"} &amp; live!</b>`,
          "",
          `🌐 <b>URL Live:</b> ${escapeHtml(deployed.url)}`,
          `📦 <b>Project:</b> <code>${escapeHtml(deployed.projectName)}</code>`,
          ...(templateLine ? [templateLine] : []),
          `📄 <b>File:</b> <code>${escapeHtml(fileList)}</code>`,
          "",
          `📝 <b>Ringkasan:</b> ${escapeHtml(generated.summary)}`,
          "",
          "💡 Mau ubah sesuatu? Balas dengan <code>/revisi &lt;perubahan&gt;</code>",
        ].join("\n"),
        doneKeyboard
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan tidak dikenal.";
      await updateStatus(`❌ <b>Gagal:</b> ${escapeHtml(message)}`);
    } finally {
      activeChats.delete(chatId);
    }
  }

  bot.callbackQuery(/^redesign:(.+)$/, async (ctx) => {
    const chatId = ctx.chat?.id;
    const projectName = ctx.match[1];
    await ctx.answerCallbackQuery({
      text: "🎨 Memanggil Bot UI/UX Designer untuk redesign...",
    });
    if (!chatId) return;

    const state = await getUserState(chatId);
    const site = state.sites.find((s) => s.projectName === projectName);
    if (!site) {
      await ctx.reply("❌ Website tidak ditemukan di riwayat.");
      return;
    }

    const statusMsg = await ctx.reply(
      `🤝 <b>Memanggil Agent UI/UX Designer</b> untuk merancang redesign <b>${escapeHtml(site.title)}</b>...`,
      { parse_mode: "HTML" }
    );

    try {
      const spec = await generateRedesignSpec(
        site.title,
        site.summary,
        site.projectName,
        config
      );
      const saved = await saveDesignToHistory(chatId, spec, site.projectName);

      const applyKeyboard = new InlineKeyboard().text(
        "🚀 Terapkan Redesign & Deploy",
        `apply_design:${saved.id}`
      );

      const messageText = [
        formatDesignSpecHtml(spec),
        "",
        `📦 <b>Target Project:</b> <code>${escapeHtml(site.projectName)}</code>`,
        "Klik tombol di bawah untuk langsung menerapkan redesign ini dan re-deploy!",
      ].join("\n");

      await ctx.api.editMessageText(chatId, statusMsg.message_id, messageText, {
        parse_mode: "HTML",
        reply_markup: applyKeyboard,
      });

      // Kirim salinan konsep redesign ke Bot UI/UX juga jika aktif
      if (config.uiuxBotToken) {
        try {
          const uiuxBot = new Bot(config.uiuxBotToken);
          await uiuxBot.api.sendMessage(
            chatId,
            [
              `🤝 <b>Permintaan Redesign diterima dari WebDevKu!</b>`,
              "",
              formatDesignSpecHtml(spec),
              "",
              "Kamu bisa revisi desain ini pakai <code>/revisi_desain &lt;perubahan&gt;</code> atau klik tombol di bawah untuk langsung deploy:",
            ].join("\n"),
            {
              parse_mode: "HTML",
              reply_markup: new InlineKeyboard().text(
                "🚀 Kirim ke WebDevKu & Deploy",
                `deploy_design:${saved.id}`
              ),
            }
          );
        } catch {
          // Abaikan jika user belum /start Bot UI/UX
        }
      }
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : "Gagal merancang redesign.";
      await ctx.api.editMessageText(
        chatId,
        statusMsg.message_id,
        `❌ <b>Gagal redesign:</b> ${escapeHtml(msg)}`,
        { parse_mode: "HTML" }
      );
    }
  });

  bot.callbackQuery(/^apply_design:(.+)$/, async (ctx) => {
    const chatId = ctx.chat?.id;
    const designId = ctx.match[1];
    await ctx.answerCallbackQuery({ text: "🚀 Menerapkan redesign..." });
    if (!chatId) return;

    const saved = await getDesignById(chatId, designId);
    if (!saved) {
      await ctx.reply("❌ Konsep desain tidak ditemukan.");
      return;
    }

    if (saved.targetProjectName) {
      await setActiveProject(chatId, saved.targetProjectName);
    }

    const instruction = [
      `Terapkan redesign UI/UX penuh berdasarkan spesifikasi berikut:`,
      `Konsep: ${saved.spec.conceptName}`,
      `Gaya Visual: ${saved.spec.visualStyle}`,
      `Palet Warna: Primary ${saved.spec.colorPalette.primary}, Secondary ${saved.spec.colorPalette.secondary}, Accent ${saved.spec.colorPalette.accent}, Background ${saved.spec.colorPalette.background}, Text ${saved.spec.colorPalette.text}`,
      `Tipografi: Heading "${saved.spec.typography.headingFont}", Body "${saved.spec.typography.bodyFont}"`,
      `Brief Developer:\n${saved.spec.developerPrompt}`,
    ].join("\n");

    await handleBuild(ctx, instruction, Boolean(saved.targetProjectName));
  });

  bot.command("buat", async (ctx) => {
    const prompt = ctx.match?.trim();
    if (!prompt) {
      await ctx.reply(
        "Ketik deskripsi websitenya setelah perintah, atau pilih template dulu pakai /template.\nContoh:\n<code>/buat Landing page jasa fotografi pernikahan elegan</code>",
        {
          parse_mode: "HTML",
          reply_markup: new InlineKeyboard().text(
            "🎨 Pilih Template",
            "open:templates"
          ),
        }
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
    const chatId = ctx.chat?.id;
    const text = ctx.message.text.trim();
    if (!chatId || text.startsWith("/")) return;

    const state = await getUserState(chatId);
    if (state.selectedTemplateId) {
      if (text.length < 8) {
        await ctx.reply(
          "Deskripsinya terlalu singkat. Jelaskan sedikit lebih detail website yang ingin dibuat ya!"
        );
        return;
      }
      await handleBuild(ctx, text, false);
      return;
    }

    await ctx.reply(
      "💡 Untuk membuat website baru, gunakan <code>/buat &lt;deskripsi&gt;</code> atau pilih template dulu lewat tombol di bawah.\nUntuk mengubah web terakhir, gunakan <code>/revisi &lt;perubahan&gt;</code>.",
      {
        parse_mode: "HTML",
        reply_markup: startKeyboard,
      }
    );
  });

  bot.catch((err) => {
    console.error("Bot error:", err.error);
  });

  return bot;
}
