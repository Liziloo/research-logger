import { Check, Copy, Terminal, Puzzle, FileCode2, ShieldCheck } from "lucide-react";
import { useState } from "react";

const ENV_SAMPLE = `API_SECRET_TOKEN=your-random-secret-token
# Use 127.0.0.1 for local-only use; use 0.0.0.0 + API_SECRET_TOKEN for LAN
HOST=127.0.0.1
PORT=3000
VAULT_DIR=./vault/PA-Zone

# Choose "lmstudio" or "openrouter"
LLM_PROVIDER=lmstudio

# LM Studio (use host.docker.internal:1234/v1 inside Dev Container)
LM_STUDIO_BASE_URL=http://localhost:1234/v1
LM_STUDIO_MODEL=
LM_STUDIO_API_KEY=lm-studio

# OpenRouter
OPENROUTER_API_KEY=
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
OPENROUTER_MODEL=openai/gpt-4o-mini`;

const ENDPOINTS = [
  { method: "GET", path: "/session/status", desc: "Returns active topic, folder, and start time." },
  { method: "POST", path: "/session/start", desc: 'Starts a session folder with { "topic": "..." }.' },
  { method: "POST", path: "/session/stop", desc: "Appends conclusion timestamp to _Index.md and stops." },
  { method: "POST", path: "/capture", desc: "Queues page extraction, AI formatting, and atomic note write." },
];

export default function ExtensionGuide({
  apiTokenConfigured,
}: {
  apiTokenConfigured: boolean;
}) {
  const [copiedEnv, setCopiedEnv] = useState(false);

  const handleCopyEnv = async () => {
    try {
      await navigator.clipboard.writeText(ENV_SAMPLE);
      setCopiedEnv(true);
      setTimeout(() => setCopiedEnv(false), 1800);
    } catch {
      // Ignore clipboard errors
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-stone-200 rounded-xl shadow-sm p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Puzzle className="w-4 h-4 text-stone-700" />
            <h2 className="text-sm font-semibold text-stone-900">
              Browser Extension Setup (research-copilot/)
            </h2>
          </div>
          <ol className="text-xs text-stone-700 space-y-2 list-decimal list-inside leading-relaxed">
            <li>
              Open <span className="font-mono">vivaldi://extensions</span> or{" "}
              <span className="font-mono">chrome://extensions</span> and enable{" "}
              <span className="font-medium">Developer mode</span>.
            </li>
            <li>
              Click <span className="font-medium">Load unpacked</span> and select
              the <span className="font-mono">research-copilot/</span> folder in
              this repository.
            </li>
            <li>
              Open the popup, expand <span className="font-medium">Connection Settings</span>, and point{" "}
              <span className="font-mono">Server URL</span> to your running logger
              (default <span className="font-mono">http://localhost:3000</span> or
              your LAN IP).
            </li>
            <li>
              If <span className="font-mono">API_SECRET_TOKEN</span> is set in{" "}
              <span className="font-mono">.env</span>, enter the same token in the
              extension settings.
            </li>
          </ol>

          <div className="pt-2 border-t border-stone-100">
            <div className="flex items-center gap-2 mb-2">
              <FileCode2 className="w-4 h-4 text-stone-700" />
              <h3 className="text-xs font-semibold text-stone-900">
                API Endpoints
              </h3>
            </div>
            <p className="text-[11px] text-stone-500 mb-2">
              {apiTokenConfigured
                ? "Bearer token authentication is enabled for these routes."
                : "API_SECRET_TOKEN is not set, so these routes are open for local development."}
            </p>
            <div className="divide-y divide-stone-100 border border-stone-200 rounded-lg overflow-hidden">
              {ENDPOINTS.map((ep) => (
                <div
                  key={ep.path}
                  className="px-3 py-2 flex items-start gap-2.5 text-xs bg-stone-50/40"
                >
                  <span
                    className={`font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                      ep.method === "GET"
                        ? "bg-sky-50 text-sky-700 border border-sky-200"
                        : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    }`}
                  >
                    {ep.method}
                  </span>
                  <div className="min-w-0">
                    <div className="font-mono font-medium text-stone-900">
                      {ep.path}
                    </div>
                    <div className="text-stone-600 text-[11px]">{ep.desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl shadow-sm p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-stone-700" />
              <h2 className="text-sm font-semibold text-stone-900">
                Local .env for LM Studio, OpenRouter & Cline
              </h2>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyEnv()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-stone-200 text-[11px] font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
            >
              {copiedEnv ? (
                <>
                  <Check className="w-3 h-3 text-emerald-600" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  Copy
                </>
              )}
            </button>
          </div>
          <p className="text-xs text-stone-600 leading-relaxed">
            API keys stay server-side in <span className="font-mono">.env</span>.
            LM Studio serves OpenAI-compatible models locally on port{" "}
            <span className="font-mono">1234</span> by default. Switch to
            OpenRouter anytime by adding{" "}
            <span className="font-mono">OPENROUTER_API_KEY</span> to your server
            environment. No OpenClaw setup is required — Cline can read and query
            your Obsidian vault folder directly.
          </p>
          <pre className="p-3.5 rounded-lg bg-stone-900 text-stone-100 text-[11px] leading-relaxed font-mono overflow-x-auto">
            {ENV_SAMPLE}
          </pre>
        </div>
      </div>

      <div className="bg-white border border-stone-200 rounded-xl shadow-sm p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-700" />
          <h2 className="text-sm font-semibold text-stone-900">
            Safe Local Setup & Agent Sandboxing
          </h2>
        </div>
        <p className="text-xs text-stone-600 leading-relaxed">
          Full instructions are included in{" "}
          <span className="font-mono font-medium text-stone-800">SAFE_SETUP.md</span>.
          Key guardrails included with this repository:
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-stone-50 border border-stone-200">
            <div className="font-mono font-medium text-stone-900 mb-1">
              .devcontainer/devcontainer.json
            </div>
            <p className="text-stone-600 leading-relaxed">
              Runs VS Code and Cline in an isolated Node.js 22 container mounting
              only this repo, while reaching host LM Studio via{" "}
              <span className="font-mono">host.docker.internal:1234</span>.
            </p>
          </div>
          <div className="p-3 rounded-lg bg-stone-50 border border-stone-200">
            <div className="font-mono font-medium text-stone-900 mb-1">
              .clineignore &amp; .clinerules
            </div>
            <p className="text-stone-600 leading-relaxed">
              Hides <span className="font-mono">.env</span>, keys, runtime state,
              and <span className="font-mono">vault/</span> from Cline and keeps
              edits scoped to a dedicated branch.
            </p>
          </div>
          <div className="p-3 rounded-lg bg-stone-50 border border-stone-200">
            <div className="font-mono font-medium text-stone-900 mb-1">
              Vault &amp; Token Defaults
            </div>
            <p className="text-stone-600 leading-relaxed">
              Keep <span className="font-mono">HOST=127.0.0.1</span> for local
              dev, set a strong <span className="font-mono">API_SECRET_TOKEN</span>{" "}
              on LAN, and point <span className="font-mono">VAULT_DIR</span> at a
              dedicated inbox subfolder.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
