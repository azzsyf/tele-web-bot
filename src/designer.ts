import { generateText, Output } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { z } from "zod";
import type { AppConfig } from "./config.js";

export const designSpecSchema = z.object({
  conceptName: z.string().describe("Nama konsep desain singkat yang catchy"),
  targetAudience: z.string().describe("Target pengguna utama website"),
  visualStyle: z
    .string()
    .describe("Gaya visual, contoh: Modern Minimalist Editorial, Dark Luxury, Warm Organic"),
  colorPalette: z.object({
    primary: z.string().describe("Warna utama (hex + nama, contoh: #0F766E Teal)"),
    secondary: z.string().describe("Warna sekunder (hex + nama)"),
    accent: z.string().describe("Warna aksen CTA (hex + nama)"),
    background: z.string().describe("Warna latar utama (hex + nama)"),
    text: z.string().describe("Warna teks utama (hex + nama)"),
  }),
  typography: z.object({
    headingFont: z.string().describe("Google Font untuk judul"),
    bodyFont: z.string().describe("Google Font untuk isi teks"),
    notes: z.string().describe("Catatan skala & hierarki tipografi"),
  }),
  sections: z
    .array(
      z.object({
        name: z.string().describe("Nama section, contoh: Hero Section"),
        layout: z.string().describe("Susunan layout & komponen visual"),
        contentBrief: z.string().describe("Ringkasan copywriting & CTA"),
      })
    )
    .min(3)
    .max(8)
    .describe("Urutan section halaman dari atas ke bawah"),
  interactions: z
    .array(z.string())
    .min(2)
    .max(5)
    .describe("Daftar mikro-interaksi & fitur JS yang disarankan"),
  developerPrompt: z
    .string()
    .describe(
      "Instruksi teknis lengkap & terstruktur untuk diserahkan ke WebDevKu agar langsung membangun HTML + Tailwind + JS persis sesuai desain ini"
    ),
});

export type DesignSpec = z.infer<typeof designSpecSchema>;

const DESIGNER_SYSTEM_PROMPT = `Kamu adalah Senior UI/UX Designer & Design System Architect kelas dunia.
Tugasmu adalah merancang spesifikasi desain UI/UX yang matang, modern, estetik, berkonversi tinggi, dan sangat jelas untuk langsung diimplementasikan oleh frontend developer (WebDevKu).

Aturan wajib:
1. Berikan palet warna dengan kode HEX yang harmonis dan punya kontras WCAG yang baik.
2. Pilih pasangan Google Fonts yang serasi dan modern.
3. Rancang urutan section yang logis, tidak berantakan, responsif mobile-first, dan punya CTA yang jelas.
4. Di field "developerPrompt", tuliskan brief teknis super jelas mencakup palet hex, font, struktur tiap section, komponen UI, dan interaksi JS yang harus dibuat oleh WebDevKu.
5. Gunakan Bahasa Indonesia yang natural dan profesional (kecuali jika prompt pengguna dalam Bahasa Inggris).`;

function resolveModelList(config: AppConfig): string[] {
  if (config.aiGatewayApiKey) {
    const primary = config.aiModel || "google/gemini-3.8-flash";
    return Array.from(
      new Set([
        primary,
        "google/gemini-3.8-flash",
        "google/gemini-3.7-flash",
        "google/gemini-3.5-flash",
      ])
    );
  }
  const primary = config.aiModel || "gemini-3.8-flash";
  return Array.from(
    new Set([
      primary,
      "gemini-3.8-flash",
      "gemini-3.7-flash",
      "gemini-3.5-flash",
      "gemini-3.5-flash-lite",
      "gemini-flash-lite-latest",
    ])
  );
}

function getModelInstance(modelId: string, config: AppConfig) {
  if (config.aiGatewayApiKey) {
    return modelId;
  }
  const google = createGoogleGenerativeAI({ apiKey: config.googleApiKey });
  return google(modelId);
}

function isRetryable(error: unknown): boolean {
  const msg = error instanceof Error ? error.message.toLowerCase() : "";
  return (
    msg.includes("high demand") ||
    msg.includes("overloaded") ||
    msg.includes("unavailable") ||
    msg.includes("no longer available") ||
    msg.includes("deprecated") ||
    msg.includes("timeout") ||
    msg.includes("aborted") ||
    msg.includes("503") ||
    msg.includes("429") ||
    msg.includes("rate limit") ||
    msg.includes("quota") ||
    msg.includes("not found")
  );
}

async function runDesigner(
  prompt: string,
  schemaName: string,
  config: AppConfig,
  onModelTry?: (modelId: string, attemptIndex: number) => Promise<void>
): Promise<DesignSpec> {
  const models = resolveModelList(config);
  let lastError: unknown;

  for (let i = 0; i < models.length; i++) {
    const modelId = models[i];
    if (onModelTry) {
      await onModelTry(modelId, i);
    }
    try {
      const result = await generateText({
        model: getModelInstance(modelId, config),
        system: DESIGNER_SYSTEM_PROMPT,
        prompt,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(18_000),
        output: Output.object({
          schema: designSpecSchema,
          name: schemaName,
          description: "Spesifikasi desain UI/UX lengkap siap kirim ke WebDevKu",
        }),
      });

      if (!result.output) {
        throw new Error("AI gagal menghasilkan spesifikasi desain UI/UX.");
      }

      return result.output;
    } catch (error) {
      lastError = error;
      console.error(`[Designer] Model ${modelId} gagal:`, error);
      if (i < models.length - 1 && isRetryable(error)) {
        continue;
      }
      throw error;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Semua model AI sedang sibuk. Silakan coba lagi sebentar.");
}

export async function generateDesignSpec(
  userPrompt: string,
  config: AppConfig,
  onModelTry?: (modelId: string, attemptIndex: number) => Promise<void>
): Promise<DesignSpec> {
  return runDesigner(
    `Rancang spesifikasi desain UI/UX lengkap untuk permintaan berikut:\n\n${userPrompt}`,
    "DesignSpec",
    config,
    onModelTry
  );
}

export async function reviseDesignSpec(
  previous: DesignSpec,
  instruction: string,
  config: AppConfig,
  onModelTry?: (modelId: string, attemptIndex: number) => Promise<void>
): Promise<DesignSpec> {
  return runDesigner(
    `Berikut spesifikasi desain UI/UX sebelumnya:\n\n${JSON.stringify(previous, null, 2)}\n\nTerapkan revisi desain berikut secara menyeluruh:\n\n${instruction}`,
    "RevisedDesignSpec",
    config,
    onModelTry
  );
}

export async function generateRedesignSpec(
  siteTitle: string,
  siteSummary: string,
  projectName: string,
  config: AppConfig
): Promise<DesignSpec> {
  return runDesigner(
    `Website yang sudah ada berjudul "${siteTitle}" (project: ${projectName}).\nRingkasan saat ini: ${siteSummary}\n\nRancang konsep REDESIGN UI/UX yang jauh lebih modern, premium, visual lebih kuat, tipografi lebih tajam, dan interaktivitas lebih menarik untuk website ini.`,
    "RedesignSpec",
    config
  );
}

export function formatDesignSpecHtml(spec: DesignSpec): string {
  const escape = (t: string) =>
    t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const sectionLines = spec.sections
    .map(
      (s, i) =>
        `${i + 1}. <b>${escape(s.name)}</b> — ${escape(s.layout)}\n   <i>${escape(s.contentBrief)}</i>`
    )
    .join("\n");

  const interactionLines = spec.interactions
    .map((item) => `• ${escape(item)}`)
    .join("\n");

  return [
    `🎨 <b>Konsep UI/UX: ${escape(spec.conceptName)}</b>`,
    `🎯 <b>Target:</b> ${escape(spec.targetAudience)}`,
    `✨ <b>Gaya Visual:</b> ${escape(spec.visualStyle)}`,
    "",
    "<b>🎨 Palet Warna:</b>",
    `• Primary: <code>${escape(spec.colorPalette.primary)}</code>`,
    `• Secondary: <code>${escape(spec.colorPalette.secondary)}</code>`,
    `• Accent/CTA: <code>${escape(spec.colorPalette.accent)}</code>`,
    `• Background: <code>${escape(spec.colorPalette.background)}</code>`,
    `• Text: <code>${escape(spec.colorPalette.text)}</code>`,
    "",
    "<b>🔤 Tipografi:</b>",
    `• Heading: <code>${escape(spec.typography.headingFont)}</code> | Body: <code>${escape(spec.typography.bodyFont)}</code>`,
    `• ${escape(spec.typography.notes)}`,
    "",
    "<b>📐 Struktur Halaman:</b>",
    sectionLines,
    "",
    "<b>⚡ Interaksi:</b>",
    interactionLines,
  ].join("\n");
}
