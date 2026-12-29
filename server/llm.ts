import {
  getLlmConfig,
  getOpenRouterBaseUrl,
  type LlmProvider,
} from "./config.js";

export interface LlmModelInfo {
  id: string;
  ownedBy?: string;
  contextLength?: number;
}

export interface LlmFormatResult {
  summary: string | null;
  provider: LlmProvider;
  model: string;
  error?: string;
}

function getProviderTarget(overrideProvider?: LlmProvider): {
  provider: LlmProvider;
  baseUrl: string;
  model: string;
  apiKey: string;
  extraHeaders: Record<string, string>;
} {
  const cfg = getLlmConfig();
  const provider = overrideProvider ?? cfg.provider;

  if (provider === "openrouter") {
    const apiKey = process.env.OPENROUTER_API_KEY?.trim() || "";
    const extraHeaders: Record<string, string> = {
      "X-Title": process.env.OPENROUTER_APP_NAME?.trim() || "Research Logger",
    };
    const siteUrl = process.env.OPENROUTER_SITE_URL?.trim();
    if (siteUrl) {
      extraHeaders["HTTP-Referer"] = siteUrl;
    }
    return {
      provider: "openrouter",
      baseUrl: getOpenRouterBaseUrl(),
      model: cfg.openRouterModel || "openai/gpt-4o-mini",
      apiKey,
      extraHeaders,
    };
  }

  return {
    provider: "lmstudio",
    baseUrl: cfg.lmStudioBaseUrl,
    model: cfg.lmStudioModel || "local-model",
    apiKey: process.env.LM_STUDIO_API_KEY?.trim() || "lm-studio",
    extraHeaders: {},
  };
}

export function cleanNoise(text: string): string {
  if (!text) return "";
  const noisePatterns = [
    /Skip Ancestry main menu.*?(?=\n\n|$)/gis,
    /Home\s+Trees\s+Search\s+Memories\s+DNA.*?(?=\n\n|$)/gis,
    /Does this record match the person in your tree\?.*?(?=\n\n|$)/gis,
    /Add new information to your tree.*?(?=\n\n|$)/gis,
    /FactsHints\d+GalleryLifeStoryExp.*?(?=\n\n|$)/gis,
    /An official website of The Church of Jesus Christ of Latter-day Saints.*?(?=\n\n|$)/gis,
    /Family Tree\s+Search\s+Memories\s+Get Involved.*?(?=\n\n|$)/gis,
    /Memorials\s+Cemeteries\s+Contribute\s+Famous.*?(?=\n\n|$)/gis,
    /We use cookies.*?(?=\n\n|$)/gis,
    /Sign [Ii]n\s+to\s+your\s+account.*?(?=\n\n|$)/gis,
  ];
  let cleaned = text;
  for (const pattern of noisePatterns) {
    cleaned = cleaned.replace(pattern, "");
  }
  cleaned = cleaned.replace(/[ \t]+/g, " ");
  return cleaned.replace(/\n{3,}/g, "\n\n").trim();
}

export async function listAvailableModels(
  provider?: LlmProvider
): Promise<{
  provider: LlmProvider;
  baseUrl: string;
  models: LlmModelInfo[];
  error?: string;
}> {
  const target = getProviderTarget(provider);

  if (target.provider === "openrouter" && !target.apiKey) {
    return {
      provider: target.provider,
      baseUrl: target.baseUrl,
      models: [],
      error: "OPENROUTER_API_KEY is not configured in server environment.",
    };
  }

  const headers: Record<string, string> = {
    ...target.extraHeaders,
  };
  if (target.apiKey) {
    headers["Authorization"] = `Bearer ${target.apiKey}`;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const resp = await fetch(`${target.baseUrl}/models`, {
      method: "GET",
      headers,
      signal: controller.signal,
    });

    if (!resp.ok) {
      return {
        provider: target.provider,
        baseUrl: target.baseUrl,
        models: [],
        error: `Endpoint returned HTTP ${resp.status}`,
      };
    }

    const payload = (await resp.json()) as {
      data?: Array<{
        id?: string;
        owned_by?: string;
        context_length?: number;
      }>;
    };

    const models: LlmModelInfo[] = Array.isArray(payload.data)
      ? payload.data
          .filter((item) => typeof item?.id === "string" && item.id.length > 0)
          .map((item) => ({
            id: item.id as string,
            ownedBy: typeof item.owned_by === "string" ? item.owned_by : undefined,
            contextLength:
              typeof item.context_length === "number"
                ? item.context_length
                : undefined,
          }))
          .sort((a, b) => a.id.localeCompare(b.id))
      : [];

    return {
      provider: target.provider,
      baseUrl: target.baseUrl,
      models,
    };
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === "AbortError"
          ? "Request timed out"
          : err.message
        : "Unable to reach endpoint";
    return {
      provider: target.provider,
      baseUrl: target.baseUrl,
      models: [],
      error: message,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function formatWithLlm(params: {
  title: string;
  url: string;
  recordData: Record<string, string>;
  textContent: string;
  selection: string;
  isImage: boolean;
}): Promise<LlmFormatResult> {
  const target = getProviderTarget();

  if (target.provider === "openrouter" && !target.apiKey) {
    return {
      summary: null,
      provider: target.provider,
      model: target.model,
      error: "OPENROUTER_API_KEY is not configured",
    };
  }

  const dataDump = Object.entries(params.recordData)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");
  const snippet = cleanNoise(params.textContent.slice(0, 3000));

  const prompt = [
    "You are an expert genealogical and historical research assistant. Analyze the following webpage content and produce a concise research log entry.",
    "",
    `Page Title: ${params.title}`,
    `URL: ${params.url}`,
    `Is Record Image / Viewer: ${params.isImage}`,
    `User Highlighted Text: ${params.selection || "None"}`,
    `Structured Record Fields:\n${dataDump || "None"}`,
    "",
    `Text / Transcription Snippet:\n${snippet || "None"}`,
    "",
    "Instructions:",
    "1. If this is a historical, vital, census, or genealogical record, format as:",
    "- **Principal Individual(s):** [Names, age/birth if available]",
    "- **Event & Date:** [Event type, date]",
    "- **Location:** [Town/County/State/Country]",
    "- **Key Relationships / Household:** [Parents, spouse, children, witnesses, associates]",
    "- **Source / Citation Details:** [Collection, DGS/film #, image #, page/certificate #]",
    "",
    "2. If this is an article, history essay, reference page (like Wikipedia), or blog, format as:",
    "- **Topic / Context:** [1-sentence summary of the page]",
    "- **Key Takeaways:** [2-3 concise bullet points with relevant historical facts]",
    "",
    "Output ONLY the markdown bullet points. Do not write conversational filler.",
  ].join("\n");

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...target.extraHeaders,
  };
  if (target.apiKey) {
    headers["Authorization"] = `Bearer ${target.apiKey}`;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);

  try {
    const resp = await fetch(`${target.baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: target.model,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.1,
      }),
      signal: controller.signal,
    });

    if (!resp.ok) {
      return {
        summary: null,
        provider: target.provider,
        model: target.model,
        error: `HTTP ${resp.status}`,
      };
    }

    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content?.trim();
    if (!content) {
      return {
        summary: null,
        provider: target.provider,
        model: target.model,
        error: "Empty completion response",
      };
    }

    return {
      summary: content,
      provider: target.provider,
      model: target.model,
    };
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === "AbortError"
          ? "Request timed out"
          : err.message
        : "Provider unreachable";
    console.warn(`[LLM:${target.provider}] ${message}. Using direct markdown fallback.`);
    return {
      summary: null,
      provider: target.provider,
      model: target.model,
      error: message,
    };
  } finally {
    clearTimeout(timeout);
  }
}
