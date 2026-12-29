import { useState, type FormEvent } from "react";
import { Plus, Trash2, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import type { CaptureResult } from "../types";

interface FieldRow {
  id: number;
  key: string;
  value: string;
}

interface CaptureFormProps {
  activeProviderLabel: string;
  onCaptured: (result: CaptureResult) => void;
}

export default function CaptureForm({
  activeProviderLabel,
  onCaptured,
}: CaptureFormProps) {
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [isImageRecord, setIsImageRecord] = useState(false);
  const [selection, setSelection] = useState("");
  const [transcription, setTranscription] = useState("");
  const [fields, setFields] = useState<FieldRow[]>([
    { id: 1, key: "", value: "" },
  ]);
  const [nextId, setNextId] = useState(2);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<CaptureResult | null>(null);

  const addFieldRow = () => {
    setFields((prev) => [...prev, { id: nextId, key: "", value: "" }]);
    setNextId((n) => n + 1);
  };

  const removeFieldRow = (id: number) => {
    setFields((prev) =>
      prev.length === 1 ? [{ id, key: "", value: "" }] : prev.filter((r) => r.id !== id)
    );
  };

  const updateFieldRow = (id: number, prop: "key" | "value", val: string) => {
    setFields((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [prop]: val } : row))
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLastResult(null);

    const recordData: Record<string, string> = {};
    for (const row of fields) {
      if (row.key.trim() && row.value.trim()) {
        recordData[row.key.trim()] = row.value.trim();
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/capture", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: url.trim(),
          title: title.trim(),
          isImageRecord,
          recordData,
          selection: selection.trim(),
          transcription: transcription.trim(),
          rawFallback: transcription.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }

      const result = data as CaptureResult;
      setLastResult(result);
      onCaptured(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save capture");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-7 bg-white border border-stone-200 rounded-xl shadow-sm p-5 space-y-4"
      >
        <div>
          <h2 className="text-sm font-semibold text-stone-900">
            Log a Research Capture
          </h2>
          <p className="text-xs text-stone-500 mt-0.5">
            Processes through <span className="font-medium">{activeProviderLabel}</span>{" "}
            and falls back cleanly to raw fields if the endpoint is offline.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">
              Page Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. John H Baker - 1880 US Census"
              className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-stone-900/15 focus:border-stone-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">
              Source URL
            </label>
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://familysearch.org/ark:/61903/..."
              className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-stone-900/15 focus:border-stone-500"
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-stone-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={isImageRecord}
            onChange={(e) => setIsImageRecord(e.target.checked)}
            className="rounded border-stone-300 text-stone-900 focus:ring-stone-900"
          />
          Record image / archive viewer (e.g. FamilySearch DGS film or Ancestry image)
        </label>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-stone-700">
              Structured Record Fields
            </label>
            <button
              type="button"
              onClick={addFieldRow}
              className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 hover:text-stone-900 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add field
            </button>
          </div>
          {fields.map((row) => (
            <div key={row.id} className="flex items-center gap-2">
              <input
                type="text"
                value={row.key}
                onChange={(e) => updateFieldRow(row.id, "key", e.target.value)}
                placeholder="Label (e.g. Birth)"
                className="w-2/5 px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs focus:outline-none focus:ring-2 focus:ring-stone-900/15"
              />
              <input
                type="text"
                value={row.value}
                onChange={(e) => updateFieldRow(row.id, "value", e.target.value)}
                placeholder="Value (e.g. 14 Apr 1842, Berks Co PA)"
                className="flex-1 px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs focus:outline-none focus:ring-2 focus:ring-stone-900/15"
              />
              <button
                type="button"
                onClick={() => removeFieldRow(row.id)}
                className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                aria-label="Remove field"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>

        <div>
          <label className="block text-xs font-medium text-stone-700 mb-1">
            Highlighted Excerpt (optional)
          </label>
          <textarea
            rows={2}
            value={selection}
            onChange={(e) => setSelection(e.target.value)}
            placeholder="Specific sentence or quote copied from the source..."
            className="w-full px-3 py-2 rounded-lg border border-stone-300 text-xs focus:outline-none focus:ring-2 focus:ring-stone-900/15"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-stone-700 mb-1">
            Transcription / Page Text
          </label>
          <textarea
            rows={4}
            value={transcription}
            onChange={(e) => setTranscription(e.target.value)}
            placeholder="Paste OCR text, deed transcription, or article body..."
            className="w-full px-3 py-2 rounded-lg border border-stone-300 text-xs focus:outline-none focus:ring-2 focus:ring-stone-900/15"
          />
        </div>

        {error && (
          <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-800 disabled:opacity-60 transition-colors cursor-pointer"
        >
          {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
          {submitting ? "Logging capture..." : "Save to Vault"}
        </button>
      </form>

      <div className="lg:col-span-5 bg-white border border-stone-200 rounded-xl shadow-sm p-5 flex flex-col">
        <h3 className="text-sm font-semibold text-stone-900 mb-1">
          Latest Note Output
        </h3>
        {!lastResult ? (
          <p className="text-xs text-stone-500 mt-2">
            Submit a capture to inspect the generated Obsidian frontmatter and
            abstract written to your vault folder.
          </p>
        ) : (
          <div className="space-y-3 mt-2 flex-1 flex flex-col">
            <div
              className={`px-3 py-2 rounded-lg border text-xs flex items-start gap-2 ${
                lastResult.aiProcessed
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-amber-50 border-amber-200 text-amber-800"
              }`}
            >
              {lastResult.aiProcessed ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-medium">
                  {lastResult.aiProcessed
                    ? `Summarized with ${lastResult.provider} (${lastResult.model})`
                    : "Saved with direct extract fallback"}
                </div>
                <div className="font-mono text-[11px] mt-0.5">
                  {lastResult.folder}/{lastResult.filename}
                </div>
                {lastResult.fallbackReason && (
                  <div className="text-[11px] mt-0.5 opacity-90">
                    Reason: {lastResult.fallbackReason}
                  </div>
                )}
              </div>
            </div>
            <pre className="flex-1 p-3 rounded-lg bg-stone-50 border border-stone-200 text-xs font-mono text-stone-800 whitespace-pre-wrap break-words overflow-auto max-h-[380px]">
              {lastResult.content}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
