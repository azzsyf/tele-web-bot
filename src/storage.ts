import { put, get } from "@vercel/blob";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { GeneratedFile } from "./vercel.js";
import type { DesignSpec } from "./designer.js";

export interface SavedDesign {
  id: string;
  spec: DesignSpec;
  targetProjectName?: string;
  createdAt: string;
}

export interface SavedSite {
  projectName: string;
  title: string;
  url: string;
  summary: string;
  templateId?: string;
  files: GeneratedFile[];
  createdAt: string;
  updatedAt: string;
}

export interface UserState {
  selectedTemplateId?: string;
  activeProjectName?: string;
  sites: SavedSite[];
  designs: SavedDesign[];
  activeDesignId?: string;
}

const MAX_HISTORY_PER_USER = 20;
const MAX_DESIGNS_PER_USER = 15;

export function isPersistentStorageEnabled(): boolean {
  return Boolean(
    process.env.BLOB_READ_WRITE_TOKEN?.trim() ||
      process.env.BLOB_STORE_ID?.trim()
  );
}

function getBlobPath(chatId: number): string {
  return `tele-web-bot/users/${chatId}.json`;
}

function getLocalPath(chatId: number): string {
  return join(process.cwd(), "data", "users", `${chatId}.json`);
}

function emptyState(): UserState {
  return { sites: [], designs: [] };
}

export async function getUserState(chatId: number): Promise<UserState> {
  if (isPersistentStorageEnabled()) {
    try {
      const result = await get(getBlobPath(chatId), {
        access: "private",
        useCache: false,
      });
      if (!result || result.statusCode !== 200 || !result.stream) {
        return emptyState();
      }
      const text = await new Response(result.stream).text();
      const parsed = JSON.parse(text) as UserState;
      return {
        selectedTemplateId: parsed.selectedTemplateId,
        activeProjectName: parsed.activeProjectName,
        sites: Array.isArray(parsed.sites) ? parsed.sites : [],
        designs: Array.isArray(parsed.designs) ? parsed.designs : [],
        activeDesignId: parsed.activeDesignId,
      };
    } catch (error) {
      console.error("Gagal membaca state dari Vercel Blob:", error);
      return emptyState();
    }
  }

  try {
    const raw = await readFile(getLocalPath(chatId), "utf-8");
    const parsed = JSON.parse(raw) as UserState;
    return {
      selectedTemplateId: parsed.selectedTemplateId,
      activeProjectName: parsed.activeProjectName,
      sites: Array.isArray(parsed.sites) ? parsed.sites : [],
      designs: Array.isArray(parsed.designs) ? parsed.designs : [],
      activeDesignId: parsed.activeDesignId,
    };
  } catch {
    return emptyState();
  }
}

export async function saveUserState(
  chatId: number,
  state: UserState
): Promise<void> {
  const payload = JSON.stringify(state);

  if (isPersistentStorageEnabled()) {
    await put(getBlobPath(chatId), payload, {
      access: "private",
      contentType: "application/json",
      allowOverwrite: true,
      addRandomSuffix: false,
    });
    return;
  }

  const filePath = getLocalPath(chatId);
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, payload, "utf-8");
}

export async function setSelectedTemplate(
  chatId: number,
  templateId?: string
): Promise<void> {
  const state = await getUserState(chatId);
  state.selectedTemplateId = templateId;
  await saveUserState(chatId, state);
}

export async function saveSiteToHistory(
  chatId: number,
  site: SavedSite
): Promise<UserState> {
  const state = await getUserState(chatId);
  const existingIndex = state.sites.findIndex(
    (s) => s.projectName === site.projectName
  );

  if (existingIndex >= 0) {
    const existing = state.sites[existingIndex];
    state.sites.splice(existingIndex, 1);
    state.sites.unshift({
      ...site,
      createdAt: existing.createdAt,
    });
  } else {
    state.sites.unshift(site);
  }

  state.sites = state.sites.slice(0, MAX_HISTORY_PER_USER);
  state.activeProjectName = site.projectName;
  state.selectedTemplateId = undefined;

  await saveUserState(chatId, state);
  return state;
}

export async function setActiveProject(
  chatId: number,
  projectName: string
): Promise<SavedSite | undefined> {
  const state = await getUserState(chatId);
  const found = state.sites.find((s) => s.projectName === projectName);
  if (!found) return undefined;

  state.activeProjectName = found.projectName;
  await saveUserState(chatId, state);
  return found;
}

export async function getActiveSite(
  chatId: number
): Promise<SavedSite | undefined> {
  const state = await getUserState(chatId);
  if (state.activeProjectName) {
    const active = state.sites.find(
      (s) => s.projectName === state.activeProjectName
    );
    if (active) return active;
  }
  return state.sites[0];
}

export async function saveDesignToHistory(
  chatId: number,
  spec: DesignSpec,
  targetProjectName?: string
): Promise<SavedDesign> {
  const state = await getUserState(chatId);
  const saved: SavedDesign = {
    id: `dsn_${Date.now().toString(36)}`,
    spec,
    targetProjectName,
    createdAt: new Date().toISOString(),
  };

  state.designs.unshift(saved);
  state.designs = state.designs.slice(0, MAX_DESIGNS_PER_USER);
  state.activeDesignId = saved.id;
  await saveUserState(chatId, state);
  return saved;
}

export async function getDesignById(
  chatId: number,
  designId?: string
): Promise<SavedDesign | undefined> {
  const state = await getUserState(chatId);
  const id = designId || state.activeDesignId;
  if (id) {
    const found = state.designs.find((d) => d.id === id);
    if (found) return found;
  }
  return state.designs[0];
}
