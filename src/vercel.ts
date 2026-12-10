import type { AppConfig } from "./config.js";

export interface GeneratedFile {
  path: string;
  content: string;
}

export interface VercelDeployResult {
  id: string;
  url: string;
  inspectorUrl?: string;
  projectName: string;
  readyState: string;
}

interface VercelDeploymentResponse {
  id: string;
  url: string;
  inspectorUrl?: string;
  readyState?: string;
  alias?: string[];
  error?: {
    code?: string;
    message?: string;
  };
}

export function sanitizeProjectName(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);

  return cleaned || `site-${Date.now()}`;
}

function buildTeamParams(config: AppConfig): URLSearchParams {
  const params = new URLSearchParams();
  if (config.vercelTeamId) {
    params.set("teamId", config.vercelTeamId);
  } else if (config.vercelTeamSlug) {
    params.set("slug", config.vercelTeamSlug);
  }
  return params;
}

async function disableDeploymentProtection(
  projectName: string,
  config: AppConfig
): Promise<void> {
  const params = buildTeamParams(config);
  const query = params.toString() ? `?${params.toString()}` : "";

  try {
    await fetch(
      `https://api.vercel.com/v9/projects/${encodeURIComponent(projectName)}${query}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${config.vercelToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ssoProtection: null,
        }),
      }
    );
  } catch (error) {
    console.warn("Gagal menonaktifkan ssoProtection otomatis:", error);
  }
}

export async function deployToVercel(
  projectName: string,
  files: GeneratedFile[],
  config: AppConfig
): Promise<VercelDeployResult> {
  if (!config.vercelToken) {
    throw new Error("DEPLOY_VERCEL_TOKEN belum diatur di environment variable.");
  }

  const safeName = sanitizeProjectName(projectName);
  const params = buildTeamParams(config);
  params.set("skipAutoDetectionConfirmation", "1");
  const query = `?${params.toString()}`;

  const payload = {
    name: safeName,
    target: "production",
    projectSettings: {
      framework: null,
      buildCommand: null,
      outputDirectory: null,
      installCommand: null,
    },
    files: files.map((file) => ({
      file: file.path.replace(/^\/+/, ""),
      data: file.content,
    })),
  };

  const response = await fetch(`https://api.vercel.com/v13/deployments${query}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.vercelToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const data = (await response.json()) as VercelDeploymentResponse;

  if (!response.ok || !data.id) {
    const reason = data.error?.message || `HTTP ${response.status}`;
    throw new Error(`Gagal deploy ke Vercel: ${reason}`);
  }

  // Pastikan website hasil deploy langsung bisa diakses publik tanpa login Vercel
  await disableDeploymentProtection(safeName, config);

  const finalState = await waitForDeploymentReady(data.id, config);
  const liveDomain =
    finalState.alias && finalState.alias.length > 0
      ? finalState.alias[0]
      : finalState.url || data.url;

  const liveUrl = liveDomain.startsWith("http")
    ? liveDomain
    : `https://${liveDomain}`;

  return {
    id: data.id,
    url: liveUrl,
    inspectorUrl: finalState.inspectorUrl || data.inspectorUrl,
    projectName: safeName,
    readyState: finalState.readyState || data.readyState || "READY",
  };
}

async function waitForDeploymentReady(
  deploymentId: string,
  config: AppConfig,
  maxWaitMs = 45_000
): Promise<VercelDeploymentResponse> {
  const params = buildTeamParams(config);
  const query = params.toString() ? `?${params.toString()}` : "";
  const deadline = Date.now() + maxWaitMs;
  let latest: VercelDeploymentResponse = { id: deploymentId, url: "" };

  while (Date.now() < deadline) {
    const res = await fetch(
      `https://api.vercel.com/v13/deployments/${encodeURIComponent(deploymentId)}${query}`,
      {
        headers: {
          Authorization: `Bearer ${config.vercelToken}`,
        },
      }
    );

    if (res.ok) {
      latest = (await res.json()) as VercelDeploymentResponse;
      if (latest.readyState === "READY") {
        return latest;
      }
      if (latest.readyState === "ERROR" || latest.readyState === "CANCELED") {
        throw new Error(
          `Deployment Vercel gagal dengan status: ${latest.readyState}`
        );
      }
    }

    await new Promise((resolve) => setTimeout(resolve, 2000));
  }

  return latest;
}
