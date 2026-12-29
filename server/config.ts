import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export type LlmProvider = "lmstudio" | "openrouter";

export interface RuntimeLlmConfig {
  provider: LlmProvider;
  lmStudioBaseUrl: string;
  lmStudioModel: string;
  openRouterModel: string;
}

export interface PublicConfigView extends RuntimeLlmConfig {
  vaultDir: string;
  openRouterBaseUrl: string;
  openRouterKeyConfigured: boolean;
  lmStudioKeyConfigured: boolean;
  apiTokenConfigured: boolean;
}

const RUNTIME_CONFIG_FILE = path.resolve(process.cwd(), "llm_config.json");

export function resolveVaultDir(): string {
  const raw = (process.env.VAULT_DIR || "./vault/PA-Zone").trim();
  const expanded = raw.startsWith("~/")
    ? path.join(os.homedir(), raw.slice(2))
    : raw === "~"
      ? os.homedir()
      : raw;
  const resolved = path.resolve(expanded);
  fs.mkdirSync(resolved, { recursive: true });
  return resolved;
}

export function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Base URL must use http:// or https://");
  }
  return parsed.toString().replace(/\/+$/, "");
}

function getDefaultProvider(): LlmProvider {
  const envVal = (process.env.LLM_PROVIDER || "").trim().toLowerCase();
  if (envVal === "openrouter") return "openrouter";
  return "lmstudio";
}

function loadDefaults(): RuntimeLlmConfig {
  const fallbackBase =
    process.env.LM_STUDIO_BASE_URL ||
    process.env.LLM_BASE_URL ||
    "http://localhost:1234/v1";
  let safeBase = "http://localhost:1234/v1";
  try {
    safeBase = normalizeBaseUrl(fallbackBase);
  } catch {
    safeBase = "http://localhost:1234/v1";
  }

  return {
    provider: getDefaultProvider(),
    lmStudioBaseUrl: safeBase,
    lmStudioModel: (
      process.env.LM_STUDIO_MODEL ||
      process.env.LLM_MODEL ||
      ""
    ).trim(),
    openRouterModel: (
      process.env.OPENROUTER_MODEL || "openai/gpt-4o-mini"
    ).trim(),
  };
}

let runtimeConfig: RuntimeLlmConfig | null = null;

export function getLlmConfig(): RuntimeLlmConfig {
  if (runtimeConfig) return runtimeConfig;
  const defaults = loadDefaults();
  if (fs.existsSync(RUNTIME_CONFIG_FILE)) {
    try {
      const parsed = JSON.parse(
        fs.readFileSync(RUNTIME_CONFIG_FILE, "utf-8")
      ) as Partial<RuntimeLlmConfig>;
      const provider: LlmProvider =
        parsed.provider === "openrouter" ? "openrouter" : "lmstudio";
      let lmStudioBaseUrl = defaults.lmStudioBaseUrl;
      if (typeof parsed.lmStudioBaseUrl === "string" && parsed.lmStudioBaseUrl.trim()) {
        try {
          lmStudioBaseUrl = normalizeBaseUrl(parsed.lmStudioBaseUrl);
        } catch {
          lmStudioBaseUrl = defaults.lmStudioBaseUrl;
        }
      }
      runtimeConfig = {
        provider,
        lmStudioBaseUrl,
        lmStudioModel:
          typeof parsed.lmStudioModel === "string"
            ? parsed.lmStudioModel.trim()
            : defaults.lmStudioModel,
        openRouterModel:
          typeof parsed.openRouterModel === "string" && parsed.openRouterModel.trim()
            ? parsed.openRouterModel.trim()
            : defaults.openRouterModel,
      };
      return runtimeConfig;
    } catch {
      // Ignore corrupt config file and fall back to env defaults.
    }
  }
  runtimeConfig = defaults;
  return runtimeConfig;
}

export function updateLlmConfig(partial: Partial<RuntimeLlmConfig>): RuntimeLlmConfig {
  const current = getLlmConfig();
  const next: RuntimeLlmConfig = { ...current };

  if (partial.provider !== undefined) {
    if (partial.provider !== "lmstudio" && partial.provider !== "openrouter") {
      throw new Error('Provider must be "lmstudio" or "openrouter"');
    }
    next.provider = partial.provider;
  }

  if (partial.lmStudioBaseUrl !== undefined) {
    next.lmStudioBaseUrl = normalizeBaseUrl(partial.lmStudioBaseUrl);
  }

  if (partial.lmStudioModel !== undefined) {
    next.lmStudioModel = String(partial.lmStudioModel).trim().slice(0, 200);
  }

  if (partial.openRouterModel !== undefined) {
    next.openRouterModel = String(partial.openRouterModel).trim().slice(0, 200);
  }

  runtimeConfig = next;
  fs.writeFileSync(RUNTIME_CONFIG_FILE, JSON.stringify(next, null, 2), "utf-8");
  return runtimeConfig;
}

export function getOpenRouterBaseUrl(): string {
  const raw = (
    process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1"
  ).trim();
  try {
    return normalizeBaseUrl(raw);
  } catch {
    return "https://openrouter.ai/api/v1";
  }
}

export function getPublicConfig(): PublicConfigView {
  const cfg = getLlmConfig();
  return {
    ...cfg,
    vaultDir: resolveVaultDir(),
    openRouterBaseUrl: getOpenRouterBaseUrl(),
    openRouterKeyConfigured: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
    lmStudioKeyConfigured: Boolean(process.env.LM_STUDIO_API_KEY?.trim()),
    apiTokenConfigured: Boolean(process.env.API_SECRET_TOKEN?.trim()),
  };
}
