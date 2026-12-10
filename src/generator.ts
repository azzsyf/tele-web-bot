import { generateText, Output } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { z } from "zod";
import type { AppConfig } from "./config.js";
import type { GeneratedFile } from "./vercel.js";
import type { WebsiteTemplate } from "./templates.js";

const websiteSchema = z.object({
  projectName: z
    .string()
    .describe(
      "Nama project singkat lowercase dengan tanda hubung untuk URL Vercel, contoh: kopi-senja-landing"
    ),
  title: z.string().describe("Judul website yang dibuat"),
  summary: z
    .string()
    .describe(
      "Ringkasan singkat (2-3 kalimat, Bahasa Indonesia) tentang desain dan bagian utama website"
    ),
  files: z
    .array(
      z.object({
        path: z
          .string()
          .describe("Path file relatif dari root, wajib ada index.html"),
        content: z.string().describe("Isi lengkap file"),
      })
    )
    .min(1)
    .describe("Daftar file website statis siap deploy ke Vercel"),
});

export type GeneratedWebsite = z.infer<typeof websiteSchema>;

const SYSTEM_PROMPT = `Kamu adalah web designer & frontend engineer profesional spesialis landing page dan website statis modern.
Tugasmu adalah membuat website lengkap, estetik, responsif (mobile & desktop), dan siap langsung di-deploy ke Vercel.

Aturan wajib:
1. Selalu sertakan file "index.html" yang lengkap (valid HTML5). Kamu boleh memisahkan "styles.css" atau "script.js" jika membantu kerapian, atau cukup semua di "index.html".
2. Gunakan Tailwind CSS via CDN (<script src="https://cdn.tailwindcss.com"></script>) dan Google Fonts yang serasi.
3. Buat desain yang modern, visual kuat, tipografi rapi, kontras warna jelas, spacing lega, dan animasi halus.
4. Sertakan interaktivitas JavaScript yang berfungsi nyata (misal: mobile navbar toggle, smooth scroll, FAQ accordion, kalkulator/filter, atau form dengan notifikasi sukses tanpa reload).
5. JANGAN gunakan URL gambar broken atau placeholder eksternal yang tidak pasti aktif. Gunakan inline SVG yang rapi, CSS gradient, atau pola dekoratif CSS/SVG.
6. Sesuaikan bahasa konten website dengan bahasa prompt pengguna (jika prompt Bahasa Indonesia, buat seluruh copywriting dalam Bahasa Indonesia yang natural dan persuasif).
7. Pastikan "projectName" unik, singkat, lowercase, hanya huruf a-z, angka 0-9, dan tanda hubung (-).`;

function resolveModelList(config: AppConfig): string[] {
  if (config.aiGatewayApiKey) {
    const primary = config.aiModel || "google/gemini-3.8-flash";
    const fallbacks = [
      "google/gemini-3.8-flash",
      "google/gemini-3.7-flash",
      "google/gemini-3.5-flash",
    ];
    return Array.from(new Set([primary, ...fallbacks]));
  }
  const primary = config.aiModel || "gemini-3.8-flash";
  const fallbacks = [
    "gemini-3.8-flash",
    "gemini-3.7-flash",
    "gemini-3.5-flash",
    "gemini-3.5-flash-lite",
    "gemini-flash-lite-latest",
  ];
  return Array.from(new Set([primary, ...fallbacks]));
}

function getModelInstance(modelId: string, config: AppConfig) {
  if (config.aiGatewayApiKey) {
    return modelId;
  }
  const google = createGoogleGenerativeAI({
    apiKey: config.googleApiKey,
  });
  return google(modelId);
}

function isRetryableModelError(error: unknown): boolean {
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

async function generateWithFallback(
  system: string,
  prompt: string,
  schemaName: string,
  schemaDescription: string,
  config: AppConfig
): Promise<GeneratedWebsite> {
  const models = resolveModelList(config);
  let lastError: unknown;

  for (let i = 0; i < models.length; i++) {
    const modelId = models[i];
    try {
      const result = await generateText({
        model: getModelInstance(modelId, config),
        system,
        prompt,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(22_000),
        output: Output.object({
          schema: websiteSchema,
          name: schemaName,
          description: schemaDescription,
        }),
      });

      if (!result.output) {
        throw new Error("AI gagal menghasilkan struktur website.");
      }

      ensureIndexHtml(result.output.files);
      return result.output;
    } catch (error) {
      lastError = error;
      if (i < models.length - 1 && isRetryableModelError(error)) {
        console.warn(
          `Model ${modelId} sibuk/gagal, mencoba fallback ke ${models[i + 1]}...`
        );
        continue;
      }
      throw error;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Semua model AI sedang sibuk. Silakan coba lagi sebentar.");
}

function ensureIndexHtml(files: GeneratedFile[]): GeneratedFile[] {
  const hasIndex = files.some(
    (f) => f.path.replace(/^\/+/, "").toLowerCase() === "index.html"
  );
  if (!hasIndex) {
    throw new Error("AI tidak menghasilkan file index.html. Silakan coba lagi.");
  }
  return files;
}

export async function generateWebsite(
  prompt: string,
  config: AppConfig,
  template?: WebsiteTemplate
): Promise<GeneratedWebsite> {
  const templateSection = template
    ? `\n\nTemplate yang dipilih pengguna: ${template.name}\nPanduan khusus template:\n${template.designGuidance}`
    : "";

  return generateWithFallback(
    `${SYSTEM_PROMPT}${templateSection}`,
    `Buatkan website lengkap sesuai permintaan berikut:\n\n${prompt}`,
    "GeneratedWebsite",
    "Website statis lengkap siap deploy ke Vercel",
    config
  );
}

export async function reviseWebsite(
  previous: GeneratedWebsite,
  instruction: string,
  config: AppConfig
): Promise<GeneratedWebsite> {
  const previousFilesText = previous.files
    .map((f) => `--- FILE: ${f.path} ---\n${f.content}`)
    .join("\n\n");

  const revised = await generateWithFallback(
    SYSTEM_PROMPT,
    `Berikut adalah kode website sebelumnya (projectName: "${previous.projectName}"):\n\n${previousFilesText}\n\nTerapkan revisi berikut secara lengkap dan pertahankan projectName "${previous.projectName}":\n\n${instruction}`,
    "RevisedWebsite",
    "Website statis hasil revisi siap re-deploy ke Vercel",
    config
  );

  return {
    ...revised,
    projectName: previous.projectName,
  };
}
