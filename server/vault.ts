import fs from "node:fs";
import path from "node:path";
import { resolveVaultDir } from "./config.js";
import { cleanNoise, formatWithLlm } from "./llm.js";

export interface SessionState {
  active: boolean;
  topic: string;
  folder: string | null;
  start_time: string | null;
}

export interface CapturePayload {
  url: string;
  title: string;
  isImageRecord?: boolean;
  recordData?: Record<string, string>;
  transcription?: string;
  selection?: string;
  rawFallback?: string;
  timestamp?: string;
}

export interface VaultNoteSummary {
  folder: string;
  filename: string;
  title: string;
  url: string;
  type: string;
  date: string;
  aiProcessed: boolean;
  aiProvider?: string;
  aiModel?: string;
}

export interface VaultFolderSummary {
  folder: string;
  noteCount: number;
  hasIndex: boolean;
  updatedAt: string;
}

export interface CaptureResult {
  folder: string;
  filename: string;
  title: string;
  aiProcessed: boolean;
  provider: string;
  model: string;
  fallbackReason?: string;
  content: string;
}

const STATE_FILE = path.resolve(process.cwd(), "session_state.json");

function defaultSession(): SessionState {
  return {
    active: false,
    topic: "General Research",
    folder: null,
    start_time: null,
  };
}

let currentSession: SessionState = loadSessionFromDisk();
let writeChain: Promise<unknown> = Promise.resolve();

function withWriteLock<T>(task: () => Promise<T> | T): Promise<T> {
  const next = writeChain.then(task, task);
  writeChain = next.catch(() => undefined);
  return next;
}

function loadSessionFromDisk(): SessionState {
  if (fs.existsSync(STATE_FILE)) {
    try {
      const parsed = JSON.parse(
        fs.readFileSync(STATE_FILE, "utf-8")
      ) as Partial<SessionState>;
      return {
        active: Boolean(parsed.active),
        topic:
          typeof parsed.topic === "string" && parsed.topic.trim()
            ? parsed.topic
            : "General Research",
        folder: typeof parsed.folder === "string" ? parsed.folder : null,
        start_time:
          typeof parsed.start_time === "string" ? parsed.start_time : null,
      };
    } catch {
      return defaultSession();
    }
  }
  return defaultSession();
}

function saveSessionToDisk(session: SessionState): void {
  fs.writeFileSync(STATE_FILE, JSON.stringify(session, null, 2), "utf-8");
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatDateParts(date: Date): {
  dateStr: string;
  timeStr: string;
  timeSlug: string;
  dateTimeStr: string;
} {
  const y = date.getFullYear();
  const m = pad2(date.getMonth() + 1);
  const d = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const mm = pad2(date.getMinutes());
  const ss = pad2(date.getSeconds());
  return {
    dateStr: `${y}-${m}-${d}`,
    timeStr: `${hh}:${mm}:${ss}`,
    timeSlug: `${hh}${mm}${ss}`,
    dateTimeStr: `${y}-${m}-${d} ${hh}:${mm}:${ss}`,
  };
}

export function sanitizeSlug(text: string): string {
  const slug = text
    .replace(/[^a-zA-Z0-9_\- ]+/g, "")
    .trim()
    .replace(/\s+/g, "-");
  return slug ? slug.slice(0, 40) : "record";
}

export function cleanUrl(url: string): string {
  return url
    .replace(/([&?])(treeref|queryId|clickref|authProvider|recId|_gl)=[^&]*/g, "")
    .replace(/[?&]+$/, "");
}

function escapeYamlString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, " ");
}

function ensureSafeChildPath(baseDir: string, ...segments: string[]): string {
  const joined = path.resolve(baseDir, ...segments);
  const rel = path.relative(baseDir, joined);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error("Invalid vault path");
  }
  return joined;
}

export function getSessionStatus(): SessionState {
  return { ...currentSession };
}

export async function startSession(topicInput?: string): Promise<SessionState> {
  const topic = (topicInput || "Family Research").trim() || "Family Research";
  const now = new Date();
  const { dateStr, dateTimeStr } = formatDateParts(now);
  const folderName = `${dateStr}-${sanitizeSlug(topic)}`;
  const vaultDir = resolveVaultDir();
  const sessionDir = ensureSafeChildPath(vaultDir, folderName);

  await withWriteLock(() => {
    fs.mkdirSync(sessionDir, { recursive: true });
    currentSession = {
      active: true,
      topic,
      folder: folderName,
      start_time: now.toISOString(),
    };
    saveSessionToDisk(currentSession);

    const indexPath = path.join(sessionDir, "_Index.md");
    if (!fs.existsSync(indexPath)) {
      const content = [
        `# Research Session: ${topic}`,
        `- **Date Started:** ${dateTimeStr}`,
        `- **Folder:** \`${folderName}\``,
        "",
        "## Captured Records",
        "",
      ].join("\n");
      fs.writeFileSync(indexPath, content, "utf-8");
    }
  });

  return getSessionStatus();
}

export async function stopSession(): Promise<{
  stopped: boolean;
  message: string;
  session: SessionState;
}> {
  if (!currentSession.active) {
    return {
      stopped: false,
      message: "No active session",
      session: getSessionStatus(),
    };
  }

  const now = new Date();
  const { dateTimeStr } = formatDateParts(now);
  const topic = currentSession.topic;
  const folder = currentSession.folder;
  const vaultDir = resolveVaultDir();

  await withWriteLock(() => {
    if (folder) {
      try {
        const indexPath = ensureSafeChildPath(vaultDir, folder, "_Index.md");
        if (fs.existsSync(indexPath)) {
          fs.appendFileSync(
            indexPath,
            `\n**Session concluded at:** ${dateTimeStr}\n`,
            "utf-8"
          );
        }
      } catch {
        // Ignore invalid folder path on close.
      }
    }

    currentSession = defaultSession();
    saveSessionToDisk(currentSession);
  });

  return {
    stopped: true,
    message: `Session '${topic}' stopped`,
    session: getSessionStatus(),
  };
}

export async function captureToVault(
  capture: CapturePayload
): Promise<CaptureResult> {
  const now = new Date();
  const { dateStr, timeStr, timeSlug, dateTimeStr } = formatDateParts(now);
  const vaultDir = resolveVaultDir();

  const sessionFolder =
    currentSession.active && currentSession.folder
      ? currentSession.folder
      : `${dateStr}-Quick-Captures`;

  const sessionDir = ensureSafeChildPath(vaultDir, sessionFolder);

  const cleanedUrl = cleanUrl(capture.url);
  const cleanedTitle =
    capture.title
      .replace(" - FamilySearch", "")
      .replace(" | Ancestry®", "")
      .trim() || "Untitled Record";
  const titleSlug = sanitizeSlug(cleanedTitle);

  const recordData = capture.recordData ?? {};
  const isImageRecord = Boolean(capture.isImageRecord);
  const selection = capture.selection?.trim() || "";
  const textContent = capture.transcription || capture.rawFallback || "";

  const llmResult = await formatWithLlm({
    title: cleanedTitle,
    url: cleanedUrl,
    recordData,
    textContent,
    selection,
    isImage: isImageRecord,
  });

  const recordFilename = `${timeSlug}-${titleSlug}.md`;
  const recordPath = ensureSafeChildPath(sessionDir, recordFilename);
  const recType = isImageRecord ? "archive-image" : "record";
  const aiFlag = llmResult.summary ? "true" : "false";

  const lines: string[] = [
    "---",
    `title: "${escapeYamlString(cleanedTitle)}"`,
    `date: ${now.toISOString()}`,
    `url: "${escapeYamlString(cleanedUrl)}"`,
    `type: ${recType}`,
    `ai_processed: ${aiFlag}`,
    `ai_provider: ${llmResult.provider}`,
    `ai_model: "${escapeYamlString(llmResult.model)}"`,
    "---",
    "",
    `# [${cleanedTitle}](${cleanedUrl})`,
    `- **Captured:** ${dateTimeStr}`,
    `- **Source Link:** ${cleanedUrl}`,
    "",
  ];

  if (isImageRecord) {
    lines.push("> 📷 **Type:** Record Image / Archive Viewer\n");
  }

  if (selection) {
    lines.push(`> **Highlighted Excerpt:**\n> ${selection}\n`);
  }

  if (llmResult.summary) {
    lines.push("## Research Abstract");
    lines.push(llmResult.summary);
  } else {
    lines.push("*(AI offline – direct extract logged)*\n");
    lines.push("## Record Data");
    const entries = Object.entries(recordData);
    if (entries.length > 0) {
      for (const [key, value] of entries) {
        const cleanVal = cleanNoise(String(value));
        if (cleanVal) {
          lines.push(`- **${key}:** ${cleanVal}`);
        }
      }
    } else if (capture.transcription) {
      const cleanSub = cleanNoise(capture.transcription).slice(0, 350).trim();
      if (cleanSub) lines.push(`> ${cleanSub}...`);
    } else if (capture.rawFallback) {
      const cleanSub = cleanNoise(capture.rawFallback).slice(0, 250).trim();
      if (cleanSub) lines.push(`> ${cleanSub}...`);
    }
  }

  const noteContent = `${lines.join("\n")}\n`;

  await withWriteLock(() => {
    fs.mkdirSync(sessionDir, { recursive: true });
    fs.writeFileSync(recordPath, noteContent, "utf-8");

    const indexPath = ensureSafeChildPath(sessionDir, "_Index.md");
    if (!fs.existsSync(indexPath)) {
      const header = [
        `# Research Session: ${currentSession.active ? currentSession.topic : "Quick Captures"}`,
        `- **Started:** ${dateStr} ${timeStr}`,
        "",
        "## Captured Records",
        "",
      ].join("\n");
      fs.writeFileSync(indexPath, header, "utf-8");
    }

    const noteStem = recordFilename.slice(0, -3);
    fs.appendFileSync(
      indexPath,
      `- [${timeStr}] [[${noteStem}|${cleanedTitle}]] — [External Source](${cleanedUrl})\n`,
      "utf-8"
    );
  });

  return {
    folder: sessionFolder,
    filename: recordFilename,
    title: cleanedTitle,
    aiProcessed: Boolean(llmResult.summary),
    provider: llmResult.provider,
    model: llmResult.model,
    fallbackReason: llmResult.summary ? undefined : llmResult.error,
    content: noteContent,
  };
}

function parseFrontmatter(content: string): Record<string, string> {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return {};
  const meta: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).trim();
    const rawVal = line.slice(colonIdx + 1).trim();
    meta[key] = rawVal.replace(/^"(.*)"$/, "$1").replace(/\\"/g, '"');
  }
  return meta;
}

export function listVaultFolders(): VaultFolderSummary[] {
  const vaultDir = resolveVaultDir();
  if (!fs.existsSync(vaultDir)) return [];

  const entries = fs.readdirSync(vaultDir, { withFileTypes: true });
  const folders: VaultFolderSummary[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dirPath = path.join(vaultDir, entry.name);
    const stat = fs.statSync(dirPath);
    const files = fs
      .readdirSync(dirPath)
      .filter((f) => f.endsWith(".md"));
    const noteCount = files.filter((f) => f !== "_Index.md").length;
    folders.push({
      folder: entry.name,
      noteCount,
      hasIndex: files.includes("_Index.md"),
      updatedAt: stat.mtime.toISOString(),
    });
  }

  return folders.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function listNotesInFolder(folder: string): VaultNoteSummary[] {
  const vaultDir = resolveVaultDir();
  const dirPath = ensureSafeChildPath(vaultDir, folder);
  if (!fs.existsSync(dirPath)) return [];

  const files = fs
    .readdirSync(dirPath)
    .filter((f) => f.endsWith(".md") && f !== "_Index.md")
    .sort((a, b) => b.localeCompare(a));

  return files.map((filename) => {
    const filePath = path.join(dirPath, filename);
    const content = fs.readFileSync(filePath, "utf-8");
    const meta = parseFrontmatter(content);
    return {
      folder,
      filename,
      title: meta.title || filename.replace(/\.md$/, ""),
      url: meta.url || "",
      type: meta.type || "record",
      date: meta.date || fs.statSync(filePath).mtime.toISOString(),
      aiProcessed: meta.ai_processed === "true",
      aiProvider: meta.ai_provider || undefined,
      aiModel: meta.ai_model || undefined,
    };
  });
}

export function readVaultFile(folder: string, filename: string): string | null {
  if (!filename.endsWith(".md")) {
    throw new Error("Only markdown files can be read");
  }
  const vaultDir = resolveVaultDir();
  const filePath = ensureSafeChildPath(vaultDir, folder, filename);
  if (!fs.existsSync(filePath)) return null;
  return fs.readFileSync(filePath, "utf-8");
}

export function deleteVaultNote(folder: string, filename: string): boolean {
  if (!filename.endsWith(".md") || filename === "_Index.md") {
    throw new Error("Invalid note filename");
  }
  const vaultDir = resolveVaultDir();
  const filePath = ensureSafeChildPath(vaultDir, folder, filename);
  if (!fs.existsSync(filePath)) return false;
  fs.unlinkSync(filePath);
  return true;
}
