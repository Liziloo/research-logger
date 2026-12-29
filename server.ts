import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import express, { type Request, type Response } from "express";
import cors from "cors";
import { verifyBearerToken } from "./server/auth.js";
import {
  getPublicConfig,
  resolveVaultDir,
  updateLlmConfig,
  type LlmProvider,
} from "./server/config.js";
import { listAvailableModels } from "./server/llm.js";
import {
  captureToVault,
  deleteVaultNote,
  getSessionStatus,
  listNotesInFolder,
  listVaultFolders,
  readVaultFile,
  startSession,
  stopSession,
  type CapturePayload,
} from "./server/vault.js";

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";
const isProd = process.env.NODE_ENV === "production";

function validateCaptureBody(body: unknown): CapturePayload | string {
  if (!body || typeof body !== "object") {
    return "Request body must be a JSON object";
  }
  const data = body as Record<string, unknown>;
  if (typeof data.url !== "string" || !data.url.trim()) {
    return "url is required";
  }
  if (typeof data.title !== "string" || !data.title.trim()) {
    return "title is required";
  }
  try {
    const parsed = new URL(data.url.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "url must start with http:// or https://";
    }
  } catch {
    return "url must be a valid URL";
  }

  const recordData: Record<string, string> = {};
  if (data.recordData && typeof data.recordData === "object") {
    for (const [k, v] of Object.entries(data.recordData as Record<string, unknown>)) {
      if (k.trim() && v !== undefined && v !== null) {
        recordData[k.trim().slice(0, 120)] = String(v).slice(0, 2000);
      }
    }
  }

  return {
    url: data.url.trim(),
    title: data.title.trim().slice(0, 300),
    isImageRecord: Boolean(data.isImageRecord),
    recordData,
    transcription:
      typeof data.transcription === "string"
        ? data.transcription.slice(0, 20000)
        : "",
    selection:
      typeof data.selection === "string" ? data.selection.slice(0, 5000) : "",
    rawFallback:
      typeof data.rawFallback === "string"
        ? data.rawFallback.slice(0, 10000)
        : "",
    timestamp:
      typeof data.timestamp === "string" ? data.timestamp : undefined,
  };
}

async function createServer() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "2mb" }));

  // Ensure vault directory exists at boot
  resolveVaultDir();

  // ---------------------------------------------------------------------------
  // Compatibility endpoints for the Research Copilot MV3 extension & scripts
  // ---------------------------------------------------------------------------
  app.get("/session/status", verifyBearerToken, (_req: Request, res: Response) => {
    res.json(getSessionStatus());
  });

  app.post(
    "/session/start",
    verifyBearerToken,
    async (req: Request, res: Response) => {
      const topic =
        typeof req.body?.topic === "string" ? req.body.topic : "Family Research";
      const session = await startSession(topic);
      res.json({ message: "Session started", session });
    }
  );

  app.post(
    "/session/stop",
    verifyBearerToken,
    async (_req: Request, res: Response) => {
      const result = await stopSession();
      res.json({ message: result.message, session: result.session });
    }
  );

  app.post("/capture", verifyBearerToken, (req: Request, res: Response) => {
    const validated = validateCaptureBody(req.body);
    if (typeof validated === "string") {
      res.status(400).json({ error: validated });
      return;
    }
    // Queue asynchronously to preserve fast extension response semantics
    void captureToVault(validated).catch((err) => {
      console.error("[capture] Failed to write note:", err);
    });
    res.json({ status: "queued" });
  });

  // ---------------------------------------------------------------------------
  // Dashboard API endpoints (/api/*)
  // ---------------------------------------------------------------------------
  app.get("/api/config", (_req: Request, res: Response) => {
    res.json(getPublicConfig());
  });

  app.post("/api/config", (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const patch: {
        provider?: LlmProvider;
        lmStudioBaseUrl?: string;
        lmStudioModel?: string;
        openRouterModel?: string;
      } = {};

      if (body.provider !== undefined) {
        if (body.provider !== "lmstudio" && body.provider !== "openrouter") {
          res.status(400).json({ error: 'provider must be "lmstudio" or "openrouter"' });
          return;
        }
        patch.provider = body.provider;
      }
      if (typeof body.lmStudioBaseUrl === "string") {
        patch.lmStudioBaseUrl = body.lmStudioBaseUrl;
      }
      if (typeof body.lmStudioModel === "string") {
        patch.lmStudioModel = body.lmStudioModel;
      }
      if (typeof body.openRouterModel === "string") {
        patch.openRouterModel = body.openRouterModel;
      }

      updateLlmConfig(patch);
      res.json(getPublicConfig());
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Invalid configuration";
      res.status(400).json({ error: msg });
    }
  });

  app.get("/api/llm/models", async (req: Request, res: Response) => {
    const rawProvider = req.query.provider;
    const provider: LlmProvider | undefined =
      rawProvider === "openrouter"
        ? "openrouter"
        : rawProvider === "lmstudio"
          ? "lmstudio"
          : undefined;
    const result = await listAvailableModels(provider);
    res.json(result);
  });

  app.get("/api/session/status", (_req: Request, res: Response) => {
    res.json(getSessionStatus());
  });

  app.post("/api/session/start", async (req: Request, res: Response) => {
    const topic =
      typeof req.body?.topic === "string" ? req.body.topic : "Family Research";
    const session = await startSession(topic);
    res.json({ message: "Session started", session });
  });

  app.post("/api/session/stop", async (_req: Request, res: Response) => {
    const result = await stopSession();
    res.json(result);
  });

  app.post("/api/capture", async (req: Request, res: Response) => {
    const validated = validateCaptureBody(req.body);
    if (typeof validated === "string") {
      res.status(400).json({ error: validated });
      return;
    }
    try {
      const result = await captureToVault(validated);
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save capture";
      res.status(500).json({ error: msg });
    }
  });

  app.get("/api/vault/folders", (_req: Request, res: Response) => {
    res.json({ folders: listVaultFolders(), vaultDir: resolveVaultDir() });
  });

  app.get("/api/vault/folders/:folder", (req: Request, res: Response) => {
    try {
      const folder = String(req.params.folder);
      res.json({ notes: listNotesInFolder(folder) });
    } catch {
      res.status(400).json({ error: "Invalid folder name" });
    }
  });

  app.get(
    "/api/vault/folders/:folder/:filename",
    (req: Request, res: Response) => {
      try {
        const folder = String(req.params.folder);
        const filename = String(req.params.filename);
        const content = readVaultFile(folder, filename);
        if (content === null) {
          res.status(404).json({ error: "File not found" });
          return;
        }
        res.json({ folder, filename, content });
      } catch {
        res.status(400).json({ error: "Invalid file path" });
      }
    }
  );

  app.delete(
    "/api/vault/folders/:folder/:filename",
    (req: Request, res: Response) => {
      try {
        const folder = String(req.params.folder);
        const filename = String(req.params.filename);
        const deleted = deleteVaultNote(folder, filename);
        if (!deleted) {
          res.status(404).json({ error: "File not found" });
          return;
        }
        res.json({ deleted: true });
      } catch {
        res.status(400).json({ error: "Invalid file path" });
      }
    }
  );

  // ---------------------------------------------------------------------------
  // Frontend serving (Vite dev middleware in dev, dist/ static in production)
  // ---------------------------------------------------------------------------
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get(/^(?!\/(?:api|session|capture)\b).*/, (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  app.listen(PORT, HOST, () => {
    console.log(`Research Logger listening on http://${HOST}:${PORT}`);
    if (!process.env.API_SECRET_TOKEN?.trim()) {
      console.warn(
        "Warning: API_SECRET_TOKEN is not set. External /session/* and /capture endpoints are open for local development."
      );
    }
  });
}

void createServer();
