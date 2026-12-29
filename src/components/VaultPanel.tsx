import { useState, useEffect, useCallback } from "react";
import {
  Folder,
  FileText,
  RefreshCw,
  Copy,
  Check,
  Download,
  Trash2,
  ExternalLink,
  BookOpen,
} from "lucide-react";
import type { VaultFolderSummary, VaultNoteSummary } from "../types";

interface VaultPanelProps {
  refreshSignal: number;
  initialFolder?: string | null;
  initialFilename?: string | null;
}

export default function VaultPanel({
  refreshSignal,
  initialFolder,
  initialFilename,
}: VaultPanelProps) {
  const [folders, setFolders] = useState<VaultFolderSummary[]>([]);
  const [vaultDir, setVaultDir] = useState("");
  const [selectedFolder, setSelectedFolder] = useState<string | null>(
    initialFolder ?? null
  );
  const [notes, setNotes] = useState<VaultNoteSummary[]>([]);
  const [hasIndex, setHasIndex] = useState(false);
  const [selectedFile, setSelectedFile] = useState<string | null>(
    initialFilename ?? null
  );
  const [fileContent, setFileContent] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadFolders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/vault/folders");
      if (!res.ok) throw new Error("Failed to load vault folders");
      const data = (await res.json()) as {
        folders: VaultFolderSummary[];
        vaultDir: string;
      };
      setFolders(data.folders);
      setVaultDir(data.vaultDir);
      if (data.folders.length > 0) {
        setSelectedFolder((prev) => {
          if (initialFolder && data.folders.some((f) => f.folder === initialFolder)) {
            return initialFolder;
          }
          if (prev && data.folders.some((f) => f.folder === prev)) {
            return prev;
          }
          return data.folders[0].folder;
        });
      } else {
        setSelectedFolder(null);
        setNotes([]);
        setSelectedFile(null);
        setFileContent(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load vault");
    } finally {
      setLoading(false);
    }
  }, [initialFolder]);

  const loadFolderNotes = useCallback(
    async (folder: string) => {
      try {
        const res = await fetch(
          `/api/vault/folders/${encodeURIComponent(folder)}`
        );
        if (!res.ok) throw new Error("Failed to load folder notes");
        const data = (await res.json()) as { notes: VaultNoteSummary[] };
        setNotes(data.notes);
        const folderMeta = folders.find((f) => f.folder === folder);
        setHasIndex(Boolean(folderMeta?.hasIndex));

        if (
          initialFilename &&
          folder === initialFolder &&
          (initialFilename === "_Index.md" ||
            data.notes.some((n) => n.filename === initialFilename))
        ) {
          setSelectedFile(initialFilename);
        } else if (
          selectedFile &&
          (selectedFile === "_Index.md" ||
            data.notes.some((n) => n.filename === selectedFile))
        ) {
          // Keep current selection
        } else if (data.notes.length > 0) {
          setSelectedFile(data.notes[0].filename);
        } else if (folderMeta?.hasIndex) {
          setSelectedFile("_Index.md");
        } else {
          setSelectedFile(null);
          setFileContent(null);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load notes");
      }
    },
    [folders, initialFilename, initialFolder, selectedFile]
  );

  useEffect(() => {
    void loadFolders();
  }, [refreshSignal, loadFolders]);

  useEffect(() => {
    if (selectedFolder) {
      void loadFolderNotes(selectedFolder);
    }
  }, [selectedFolder, folders, loadFolderNotes]);

  useEffect(() => {
    setConfirmDelete(false);
    if (!selectedFolder || !selectedFile) {
      setFileContent(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/vault/folders/${encodeURIComponent(selectedFolder)}/${encodeURIComponent(selectedFile)}`
        );
        if (!res.ok) {
          if (!cancelled) setFileContent(null);
          return;
        }
        const data = (await res.json()) as { content: string };
        if (!cancelled) setFileContent(data.content);
      } catch {
        if (!cancelled) setFileContent(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedFolder, selectedFile, refreshSignal]);

  const handleCopy = async () => {
    if (!fileContent) return;
    try {
      await navigator.clipboard.writeText(fileContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in restricted iframe contexts
    }
  };

  const handleDownload = () => {
    if (!fileContent || !selectedFile) return;
    const blob = new Blob([fileContent], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = selectedFile;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async () => {
    if (!selectedFolder || !selectedFile || selectedFile === "_Index.md") return;
    try {
      const res = await fetch(
        `/api/vault/folders/${encodeURIComponent(selectedFolder)}/${encodeURIComponent(selectedFile)}`,
        { method: "DELETE" }
      );
      if (!res.ok) throw new Error("Failed to delete note");
      setConfirmDelete(false);
      setSelectedFile(null);
      setFileContent(null);
      await loadFolders();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete note");
    }
  };

  const selectedNoteMeta = notes.find((n) => n.filename === selectedFile);

  return (
    <section className="bg-white border border-stone-200 rounded-xl shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-stone-900">Obsidian Vault Notes</h2>
          {vaultDir && (
            <p className="text-xs text-stone-500 font-mono mt-0.5 truncate max-w-xl">
              {vaultDir}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => void loadFolders()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 text-xs font-medium text-stone-700 hover:bg-stone-50 transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="mx-5 mt-4 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {folders.length === 0 ? (
        <div className="px-6 py-14 text-center">
          <BookOpen className="w-8 h-8 text-stone-300 mx-auto mb-3" />
          <p className="text-sm font-medium text-stone-700">
            No research sessions yet
          </p>
          <p className="text-xs text-stone-500 mt-1 max-w-sm mx-auto">
            Start a session or log a capture from the Manual Capture tab or the
            browser extension to create atomic Markdown notes and an{" "}
            <span className="font-mono">_Index.md</span> file.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[420px]">
          {/* Sessions column */}
          <div className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-stone-200 p-3 space-y-1 bg-stone-50/50">
            <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-stone-500">
              Sessions
            </div>
            {folders.map((f) => {
              const active = f.folder === selectedFolder;
              return (
                <button
                  key={f.folder}
                  type="button"
                  onClick={() => {
                    setSelectedFolder(f.folder);
                    setSelectedFile(null);
                  }}
                  className={`w-full text-left px-2.5 py-2 rounded-lg text-xs transition-colors flex items-start gap-2 cursor-pointer ${
                    active
                      ? "bg-stone-900 text-white"
                      : "text-stone-700 hover:bg-stone-100"
                  }`}
                >
                  <Folder
                    className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                      active ? "text-stone-200" : "text-stone-400"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium truncate">{f.folder}</div>
                    <div
                      className={`text-[11px] ${
                        active ? "text-stone-300" : "text-stone-500"
                      }`}
                    >
                      {f.noteCount} {f.noteCount === 1 ? "note" : "notes"}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Notes list column */}
          <div className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-stone-200 p-3 space-y-1">
            <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-stone-500">
              Files
            </div>
            {hasIndex && (
              <button
                type="button"
                onClick={() => setSelectedFile("_Index.md")}
                className={`w-full text-left px-2.5 py-2 rounded-lg text-xs transition-colors flex items-center gap-2 cursor-pointer ${
                  selectedFile === "_Index.md"
                    ? "bg-emerald-50 text-emerald-900 border border-emerald-200"
                    : "text-stone-700 hover:bg-stone-50 border border-transparent"
                }`}
              >
                <FileText className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                <span className="font-mono font-medium">_Index.md</span>
              </button>
            )}
            {notes.map((note) => {
              const active = selectedFile === note.filename;
              return (
                <button
                  key={note.filename}
                  type="button"
                  onClick={() => setSelectedFile(note.filename)}
                  className={`w-full text-left px-2.5 py-2 rounded-lg text-xs transition-colors border cursor-pointer ${
                    active
                      ? "bg-stone-100 border-stone-300 text-stone-900"
                      : "border-transparent text-stone-700 hover:bg-stone-50"
                  }`}
                >
                  <div className="font-medium truncate">{note.title}</div>
                  <div className="flex items-center gap-1.5 mt-1 text-[11px] text-stone-500">
                    <span
                      className={
                        note.aiProcessed
                          ? "text-emerald-700 font-medium"
                          : "text-amber-700 font-medium"
                      }
                    >
                      {note.aiProcessed ? "AI summary" : "Direct extract"}
                    </span>
                    {note.type === "archive-image" && (
                      <span>· Image record</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Markdown viewer column */}
          <div className="lg:col-span-6 flex flex-col">
            <div className="px-4 py-2.5 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2 bg-stone-50/40">
              <div className="min-w-0">
                <div className="text-xs font-mono font-medium text-stone-800 truncate">
                  {selectedFile || "Select a file"}
                </div>
                {selectedNoteMeta?.url && (
                  <a
                    href={selectedNoteMeta.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-emerald-700 hover:underline mt-0.5 truncate max-w-xs"
                  >
                    Source link
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              {fileContent !== null && selectedFile && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-stone-200 bg-white text-[11px] font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
                  >
                    {copied ? (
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
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-stone-200 bg-white text-[11px] font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    .md
                  </button>
                  {selectedFile !== "_Index.md" &&
                    (confirmDelete ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleDelete()}
                          className="px-2 py-1 rounded-md bg-red-600 text-white text-[11px] font-medium hover:bg-red-700 cursor-pointer"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                          className="px-2 py-1 rounded-md border border-stone-200 bg-white text-[11px] text-stone-600 hover:bg-stone-50 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        title="Delete note"
                        className="inline-flex items-center p-1.5 rounded-md border border-stone-200 bg-white text-stone-500 hover:text-red-600 hover:border-red-200 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    ))}
                </div>
              )}
            </div>

            <div className="flex-1 p-4 overflow-auto bg-stone-50/30">
              {fileContent !== null ? (
                <pre className="text-xs leading-relaxed font-mono text-stone-800 whitespace-pre-wrap break-words">
                  {fileContent}
                </pre>
              ) : (
                <p className="text-xs text-stone-400">
                  Choose a session file to preview its Markdown output.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
