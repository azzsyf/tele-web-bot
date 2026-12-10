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

function resolveModel(config: AppConfig) {
  if (config.aiGatewayApiKey) {
    return config.aiModel || "google/gemini-2.5-flash";
  }
  const google = createGoogleGenerativeAI({
    apiKey: config.googleApiKey,
  });
  return google(config.aiModel || "gemini-2.5-flash");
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

  const result = await generateText({
    model: resolveModel(config),
    system: `${SYSTEM_PROMPT}${templateSection}`,
    prompt: `Buatkan website lengkap sesuai permintaan berikut:\n\n${prompt}`,
    output: Output.object({
      schema: websiteSchema,
      name: "GeneratedWebsite",
      description: "Website statis lengkap siap deploy ke Vercel",
    }),
  });

  if (!result.output) {
    throw new Error("AI gagal menghasilkan struktur website.");
  }

  ensureIndexHtml(result.output.files);
  return result.output;
}

export async function reviseWebsite(
  previous: GeneratedWebsite,
  instruction: string,
  config: AppConfig
): Promise<GeneratedWebsite> {
  const previousFilesText = previous.files
    .map((f) => `--- FILE: ${f.path} ---\n${f.content}`)
    .join("\n\n");

  const result = await generateText({
    model: resolveModel(config),
    system: SYSTEM_PROMPT,
    prompt: `Berikut adalah kode website sebelumnya (projectName: "${previous.projectName}"):\n\n${previousFilesText}\n\nTerapkan revisi berikut secara lengkap dan pertahankan projectName "${previous.projectName}":\n\n${instruction}`,
    output: Output.object({
      schema: websiteSchema,
      name: "RevisedWebsite",
      description: "Website statis hasil revisi siap re-deploy ke Vercel",
    }),
  });

  if (!result.output) {
    throw new Error("AI gagal menghasilkan revisi website.");
  }

  ensureIndexHtml(result.output.files);
  return {
    ...result.output,
    projectName: previous.projectName,
  };
}
