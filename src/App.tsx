import { useState, useEffect, useCallback } from "react";
import {
  Play,
  Square,
  RefreshCw,
  Server,
  Cloud,
  Check,
  AlertCircle,
  Loader2,
  BookMarked,
} from "lucide-react";
import type {
  CaptureResult,
  LlmModelInfo,
  LlmProvider,
  PublicConfig,
  SessionState,
} from "./types";
import VaultPanel from "./components/VaultPanel";
import CaptureForm from "./components/CaptureForm";
import ExtensionGuide from "./components/ExtensionGuide";

type ActiveTab = "vault" | "capture" | "extension";

const OPENROUTER_SUGGESTIONS = [
  "openai/gpt-4o-mini",
  "anthropic/claude-3.5-haiku",
  "google/gemini-2.5-flash",
  "mistralai/mistral-small-3.1-24b-instruct",
  "qwen/qwen-2.5-7b-instruct",
];

export default function App() {
  const [tab, setTab] = useState<ActiveTab>("vault");
  const [session, setSession] = useState<SessionState>({
    active: false,
    topic: "General Research",
    folder: null,
    start_time: null,
  });
  const [topicInput, setTopicInput] = useState("");
  const [sessionBusy, setSessionBusy] = useState(false);

  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [provider, setProvider] = useState<LlmProvider>("lmstudio");
  const [lmStudioBaseUrl, setLmStudioBaseUrl] = useState(
    "http://localhost:1234/v1"
  );
  const [lmStudioModel, setLmStudioModel] = useState("");
  const [openRouterModel, setOpenRouterModel] = useState("openai/gpt-4o-mini");

  const [savingConfig, setSavingConfig] = useState(false);
  const [configMessage, setConfigMessage] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const [models, setModels] = useState<LlmModelInfo[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);

  const [vaultRefresh, setVaultRefresh] = useState(0);
  const [focusFolder, setFocusFolder] = useState<string | null>(null);
  const [focusFilename, setFocusFilename] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadInitialState = useCallback(async () => {
    try {
      const [statusRes, cfgRes] = await Promise.all([
        fetch("/api/session/status"),
        fetch("/api/config"),
      ]);
      if (!statusRes.ok || !cfgRes.ok) {
        throw new Error("Could not connect to Research Logger backend");
      }
      const statusData = (await statusRes.json()) as SessionState;
      const cfgData = (await cfgRes.json()) as PublicConfig;

      setSession(statusData);
      if (statusData.active && statusData.topic) {
        setTopicInput(statusData.topic);
      }
      setConfig(cfgData);
      setProvider(cfgData.provider);
      setLmStudioBaseUrl(cfgData.lmStudioBaseUrl);
      setLmStudioModel(cfgData.lmStudioModel);
      setOpenRouterModel(cfgData.openRouterModel);
      setLoadError(null);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Unable to load server state"
      );
    }
  }, []);

  useEffect(() => {
    void loadInitialState();
  }, [loadInitialState]);

  const handleToggleSession = async () => {
    setSessionBusy(true);
    try {
      const nextActive = !session.active;
      const endpoint = nextActive ? "/api/session/start" : "/api/session/stop";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: nextActive
          ? JSON.stringify({ topic: topicInput.trim() || "Family Research" })
          : undefined,
      });
      if (!res.ok) throw new Error("Failed to update session");
      const data = (await res.json()) as { session: SessionState };
      setSession(data.session);
      if (!data.session.active) {
        setTopicInput("");
      } else {
        setFocusFolder(data.session.folder);
        setFocusFilename("_Index.md");
      }
      setVaultRefresh((n) => n + 1);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Could not toggle session"
      );
    } finally {
      setSessionBusy(false);
    }
  };

  const handleSaveConfig = async (overrideProvider?: LlmProvider) => {
    const targetProvider = overrideProvider ?? provider;
    setSavingConfig(true);
    setConfigMessage(null);
    try {
      const res = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: targetProvider,
          lmStudioBaseUrl: lmStudioBaseUrl.trim(),
          lmStudioModel: lmStudioModel.trim(),
          openRouterModel: openRouterModel.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save settings");
      const nextCfg = data as PublicConfig;
      setConfig(nextCfg);
      setProvider(nextCfg.provider);
      setLmStudioBaseUrl(nextCfg.lmStudioBaseUrl);
      setLmStudioModel(nextCfg.lmStudioModel);
      setOpenRouterModel(nextCfg.openRouterModel);
      setConfigMessage({
        type: "ok",
        text: `Active provider saved: ${
          nextCfg.provider === "lmstudio" ? "LM Studio" : "OpenRouter"
        }`,
      });
    } catch (err) {
      setConfigMessage({
        type: "err",
        text: err instanceof Error ? err.message : "Could not save settings",
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleFetchModels = async () => {
    setLoadingModels(true);
    setModelsError(null);
    setModels([]);
    try {
      // Save current base URL first if querying LM Studio
      if (provider === "lmstudio" && lmStudioBaseUrl.trim()) {
        await fetch("/api/config", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lmStudioBaseUrl: lmStudioBaseUrl.trim(),
          }),
        });
      }
      const res = await fetch(`/api/llm/models?provider=${provider}`);
      const data = (await res.json()) as {
        models: LlmModelInfo[];
        error?: string;
      };
      if (data.error) {
        setModelsError(data.error);
      } else if (data.models.length === 0) {
        setModelsError("Connected, but no models were returned.");
      } else {
        setModels(data.models);
      }
    } catch (err) {
      setModelsError(
        err instanceof Error ? err.message : "Failed to fetch models"
      );
    } finally {
      setLoadingModels(false);
    }
  };

  const handleCaptured = (result: CaptureResult) => {
    setFocusFolder(result.folder);
    setFocusFilename(result.filename);
    setVaultRefresh((n) => n + 1);
  };

  const activeProviderLabel =
    config?.provider === "openrouter"
      ? `OpenRouter · ${config.openRouterModel || "openai/gpt-4o-mini"}`
      : `LM Studio · ${config?.lmStudioModel || "local-model"}`;

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      <header className="bg-white border-b border-stone-200 sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <BookMarked className="w-5 h-5 text-stone-800 shrink-0" />
            <h1 className="text-base font-semibold tracking-tight text-stone-900 truncate">
              Research Logger
            </h1>
            {session.active && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold tracking-wider uppercase">
                REC
              </span>
            )}
          </div>

          <div className="hidden sm:flex items-center gap-2 text-xs text-stone-600">
            <span className="font-mono truncate max-w-[260px]">
              {activeProviderLabel}
            </span>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {loadError && (
          <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
        )}

        {/* Top controls grid: Session + AI Provider */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Session card */}
          <section className="lg:col-span-5 bg-white border border-stone-200 rounded-xl shadow-sm p-5 flex flex-col justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-stone-900">
                Research Session
              </h2>
              <p className="text-xs text-stone-500 mt-0.5">
                Group captured records under a dated session folder with an
                Obsidian <span className="font-mono">_Index.md</span>.
              </p>

              <div className="mt-4">
                <label
                  htmlFor="topicInput"
                  className="block text-xs font-medium text-stone-700 mb-1"
                >
                  Session Topic
                </label>
                <input
                  id="topicInput"
                  type="text"
                  value={topicInput}
                  disabled={session.active}
                  onChange={(e) => setTopicInput(e.target.value)}
                  placeholder="e.g. Baker Family - Berks Co Deeds"
                  className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm disabled:bg-stone-100 disabled:text-stone-600 focus:outline-none focus:ring-2 focus:ring-stone-900/15 focus:border-stone-500"
                />
              </div>

              {session.active && session.folder && (
                <div className="mt-3 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                  Logging to{" "}
                  <span className="font-mono font-medium">{session.folder}</span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => void handleToggleSession()}
              disabled={sessionBusy}
              className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-sm font-semibold text-white transition-colors cursor-pointer disabled:opacity-60 ${
                session.active
                  ? "bg-red-600 hover:bg-red-700"
                  : "bg-emerald-600 hover:bg-emerald-700"
              }`}
            >
              {sessionBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : session.active ? (
                <Square className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4" />
              )}
              {session.active ? "Stop Session" : "Start Session"}
            </button>
          </section>

          {/* AI Provider card (LM Studio / OpenRouter) */}
          <section className="lg:col-span-7 bg-white border border-stone-200 rounded-xl shadow-sm p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-stone-900">
                  Model Provider
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  Choose local LM Studio or OpenRouter for record abstracting.
                </p>
              </div>

              <div className="inline-flex p-1 rounded-lg bg-stone-100 border border-stone-200">
                <button
                  type="button"
                  onClick={() => {
                    setProvider("lmstudio");
                    setModels([]);
                    setModelsError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    provider === "lmstudio"
                      ? "bg-white text-stone-900 shadow-xs"
                      : "text-stone-600 hover:text-stone-900"
                  }`}
                >
                  <Server className="w-3.5 h-3.5" />
                  LM Studio
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProvider("openrouter");
                    setModels([]);
                    setModelsError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    provider === "openrouter"
                      ? "bg-white text-stone-900 shadow-xs"
                      : "text-stone-600 hover:text-stone-900"
                  }`}
                >
                  <Cloud className="w-3.5 h-3.5" />
                  OpenRouter
                </button>
              </div>
            </div>

            {provider === "lmstudio" ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    LM Studio Base URL
                  </label>
                  <input
                    type="text"
                    value={lmStudioBaseUrl}
                    onChange={(e) => setLmStudioBaseUrl(e.target.value)}
                    placeholder="http://localhost:1234/v1"
                    className="w-full px-3 py-2 rounded-lg border border-stone-300 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-stone-900/15"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Model ID
                  </label>
                  <input
                    type="text"
                    list="lmstudio-models"
                    value={lmStudioModel}
                    onChange={(e) => setLmStudioModel(e.target.value)}
                    placeholder="Leave blank or pick loaded model"
                    className="w-full px-3 py-2 rounded-lg border border-stone-300 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-stone-900/15"
                  />
                  <datalist id="lmstudio-models">
                    {models.map((m) => (
                      <option key={m.id} value={m.id} />
                    ))}
                  </datalist>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-xs">
                  <span className="font-mono text-stone-700">
                    OPENROUTER_API_KEY
                  </span>
                  <span
                    className={`font-medium ${
                      config?.openRouterKeyConfigured
                        ? "text-emerald-700"
                        : "text-amber-700"
                    }`}
                  >
                    {config?.openRouterKeyConfigured
                      ? "Configured on server"
                      : "Not set in .env"}
                  </span>
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    OpenRouter Model ID
                  </label>
                  <input
                    type="text"
                    list="openrouter-models"
                    value={openRouterModel}
                    onChange={(e) => setOpenRouterModel(e.target.value)}
                    placeholder="openai/gpt-4o-mini"
                    className="w-full px-3 py-2 rounded-lg border border-stone-300 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-stone-900/15"
                  />
                  <datalist id="openrouter-models">
                    {(models.length > 0
                      ? models.map((m) => m.id)
                      : OPENROUTER_SUGGESTIONS
                    ).map((id) => (
                      <option key={id} value={id} />
                    ))}
                  </datalist>
                </div>
              </div>
            )}

            {models.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 max-h-24 overflow-y-auto pt-1">
                {models.slice(0, 12).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      provider === "lmstudio"
                        ? setLmStudioModel(m.id)
                        : setOpenRouterModel(m.id)
                    }
                    className="px-2 py-1 rounded border border-stone-200 bg-stone-50 text-[11px] font-mono text-stone-700 hover:bg-stone-100 cursor-pointer"
                  >
                    {m.id}
                  </button>
                ))}
              </div>
            )}

            {modelsError && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                {modelsError}
              </p>
            )}

            {configMessage && (
              <p
                className={`text-xs rounded-lg px-3 py-2 border flex items-center gap-1.5 ${
                  configMessage.type === "ok"
                    ? "text-emerald-800 bg-emerald-50 border-emerald-200"
                    : "text-red-700 bg-red-50 border-red-200"
                }`}
              >
                {configMessage.type === "ok" ? (
                  <Check className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                )}
                {configMessage.text}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleSaveConfig()}
                disabled={savingConfig}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-medium hover:bg-stone-800 disabled:opacity-60 cursor-pointer"
              >
                {savingConfig && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Save & Use{" "}
                {provider === "lmstudio" ? "LM Studio" : "OpenRouter"}
              </button>
              <button
                type="button"
                onClick={() => void handleFetchModels()}
                disabled={loadingModels}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loadingModels ? "animate-spin" : ""}`}
                />
                Fetch Models
              </button>
            </div>
          </section>
        </div>

        {/* Navigation tabs */}
        <nav className="border-b border-stone-200 flex items-center gap-6">
          {(
            [
              { id: "vault", label: "Vault Notes" },
              { id: "capture", label: "Manual Capture" },
              { id: "extension", label: "Extension & API" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`pb-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
                tab === item.id
                  ? "border-stone-900 text-stone-900"
                  : "border-transparent text-stone-500 hover:text-stone-800"
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Active tab view */}
        {tab === "vault" && (
          <VaultPanel
            refreshSignal={vaultRefresh}
            initialFolder={focusFolder}
            initialFilename={focusFilename}
          />
        )}
        {tab === "capture" && (
          <CaptureForm
            activeProviderLabel={activeProviderLabel}
            onCaptured={handleCaptured}
          />
        )}
        {tab === "extension" && (
          <ExtensionGuide
            apiTokenConfigured={Boolean(config?.apiTokenConfigured)}
          />
        )}
      </main>
    </div>
  );
}
