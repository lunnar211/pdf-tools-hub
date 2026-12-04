// Custom browser tools that need their own result display (not the
// SimplePdfTool download card): PDF to Text, PDF Metadata, Text to PDF,
// PDF Inspector. Same upload zone / quota / error UX as the other tools.
"use client";
import { useEffect, useState } from "react";
import { Loader2, AlertTriangle, Download, Copy, Check } from "lucide-react";
import { Button } from "./ui/button";
import { UploadZone } from "./upload-zone";
import { LimitCounter } from "./limit-counter";
import { ToolResult } from "./tool-result";
import { PDF_KINDS, formatBytes } from "@/lib/file-detect";
import { fileToBytes, extractPdfText } from "@/lib/pdf-client";
import { countToolUse, refundToolUse, downloadBlob, saveToHistory } from "@/lib/client-tool";
import { getMetadata, setMetadata, textToPdf, inspectPdf, countWords, type PdfMetadata, type PdfInfo } from "@/lib/pdf-tools-core";
import { takeDroppedFile } from "@/lib/dropped-file";

const SELECT_CLASS =
  "min-h-[44px] w-full rounded-lg border-2 border-[#99f6e4] bg-white px-3 py-2 text-slate-900 dark:border-teal-800 dark:bg-slate-800 dark:text-white";
const LABEL_CLASS = "block font-bold text-slate-900 dark:text-white";

function useDroppedPdf(onFile: (f: File) => void) {
  useEffect(() => {
    const f = takeDroppedFile();
    if (f && f.type === "application/pdf") onFile(f);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

function ErrorBox({ error }: { error: string }) {
  if (!error) return null;
  return (
    <p role="alert" className="mt-4 flex items-start gap-2 rounded-lg border border-[#dc2626] bg-red-50 p-3 font-medium text-[#991b1b] dark:bg-red-950 dark:text-red-200">
      <AlertTriangle className="mt-0.5 shrink-0" size={18} aria-hidden="true" /> {error}
    </p>
  );
}

function Shell({ children, counterKey }: { children: React.ReactNode; counterKey: number }) {
  return (
    <div className="rounded-2xl border-2 border-[#99f6e4] bg-white p-5 dark:border-teal-900 dark:bg-slate-900">
      {children}
      <div className="mt-3">
        <LimitCounter refreshKey={counterKey} />
      </div>
    </div>
  );
}

// ---------------- PDF to Text ----------------

export function PdfToTextTool() {
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [error, setError] = useState("");
  const [counterKey, setCounterKey] = useState(0);
  const [result, setResult] = useState<{ text: string; words: number; chars: number; pages: number } | null>(null);
  const [copied, setCopied] = useState(false);
  useDroppedPdf((f) => setFiles([f]));

  const convert = async () => {
    const file = files[0];
    if (!file) return;
    setError("");
    setBusy(true);
    setProgressText("Checking your daily limit…");
    const blocked = await countToolUse("pdf-to-text");
    if (blocked) {
      setError(blocked);
      setBusy(false);
      return;
    }
    try {
      const bytes = await fileToBytes(file);
      const out = await extractPdfText(bytes, (done, total) => setProgressText(`Reading page ${done} of ${total}…`));
      if (!out.full.trim()) {
        throw new Error("No text was found in this PDF. Scanned pages are pictures of text, not real text — run the scan through OCR first to add a text layer.");
      }
      setResult({ text: out.full, words: out.words, chars: out.chars, pages: out.pages.length });
      setCounterKey((k) => k + 1);
    } catch (err) {
      void refundToolUse("pdf-to-text");
      setError(err instanceof Error ? err.message : "Could not read the text from this PDF.");
    } finally {
      setBusy(false);
    }
  };

  const downloadTxt = () => {
    if (!result || !files[0]) return;
    const blob = new Blob([result.text], { type: "text/plain" });
    downloadBlob(blob, files[0].name.replace(/\.pdf$/i, "") + ".txt");
  };

  const copy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Copy was blocked by the browser — select the text and copy it manually.");
    }
  };

  return (
    <Shell counterKey={counterKey}>
      <UploadZone files={files} onFilesChange={(f) => { setFiles(f); setResult(null); setError(""); }} accept=".pdf,application/pdf" allowedKinds={PDF_KINDS} maxBytes={25 * 1024 * 1024} maxFiles={1} multiple={false} label="Choose a PDF to read" hint="One PDF, up to 25 MB. Drop, paste (Ctrl+V), or browse." />
      <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Read in your browser — your file never leaves this device.</p>
      <div className="mt-5">
        <Button type="button" variant="accent" onClick={() => void convert()} disabled={busy || files.length === 0}>
          {busy && <Loader2 className="animate-spin" size={20} aria-hidden="true" />}
          {busy ? "Reading…" : "Extract text"}
        </Button>
        {busy && progressText && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300" role="status" aria-live="polite">{progressText}</p>}
      </div>
      <ErrorBox error={error} />
      {result && (
        <div className="mt-5" role="status">
          <p className="font-mono text-sm font-bold text-slate-700 dark:text-slate-200">
            {result.pages} {result.pages === 1 ? "page" : "pages"} · {result.words.toLocaleString()} words · {result.chars.toLocaleString()} characters
          </p>
          <label htmlFor="extracted-text" className="sr-only">Extracted text</label>
          <textarea id="extracted-text" readOnly value={result.text} rows={12} className="mt-2 w-full rounded-lg border-2 border-[#99f6e4] bg-white px-3 py-2 font-mono text-sm dark:border-teal-800 dark:bg-slate-800" />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" onClick={() => void copy()}>
              {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />} {copied ? "Copied" : "Copy text"}
            </Button>
            <Button type="button" variant="accent" onClick={downloadTxt}>
              <Download size={18} aria-hidden="true" /> Download .txt
            </Button>
          </div>
        </div>
      )}
    </Shell>
  );
}

// ---------------- PDF Metadata ----------------

export function MetadataTool() {
  const [files, setFiles] = useState<File[]>([]);
  const [meta, setMeta] = useState<PdfMetadata | null>(null);
  const [stripAll, setStripAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [counterKey, setCounterKey] = useState(0);
  const [result, setResult] = useState<{ url: string; name: string; size: number } | null>(null);
  useDroppedPdf((f) => setFiles([f]));

  useEffect(() => {
    const file = files[0];
    if (!file) return;
    let alive = true;
    fileToBytes(file)
      .then((b) => getMetadata(b))
      .then((m) => {
        if (alive) setMeta(m);
      })
      .catch(() => {
        if (alive) setError("Could not read this PDF's metadata.");
      });
    return () => {
      alive = false;
    };
  }, [files]);

  const reset = () => {
    if (result?.url.startsWith("blob:")) URL.revokeObjectURL(result.url);
    setResult(null);
    setFiles([]);
    setMeta(null);
    setError("");
  };

  const save = async () => {
    const file = files[0];
    if (!file || !meta) return;
    setError("");
    setBusy(true);
    const blocked = await countToolUse("pdf-metadata");
    if (blocked) {
      setError(blocked);
      setBusy(false);
      return;
    }
    try {
      const bytes = await fileToBytes(file);
      const next: PdfMetadata = stripAll
        ? { title: "", author: "", subject: "", keywords: "", creator: "", producer: "" }
        : meta;
      const out = await setMetadata(bytes, next, stripAll);
      const blob = new Blob([out as unknown as BlobPart], { type: "application/pdf" });
      const name = file.name.replace(/\.pdf$/i, "") + "-metadata.pdf";
      setResult({ url: URL.createObjectURL(blob), name, size: blob.size });
      setCounterKey((k) => k + 1);
      void saveToHistory("pdf-metadata", name, blob);
      downloadBlob(blob, name);
    } catch (err) {
      void refundToolUse("pdf-metadata");
      setError(err instanceof Error ? err.message : "Could not save the metadata.");
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <ToolResult tool="pdf-metadata" resultLabel="Your PDF with updated metadata" name={result.name} size={result.size} url={result.url} note="Edited in your browser — your file never left this device." onReset={reset} />
    );
  }

  const field = (key: keyof PdfMetadata, label: string) => (
    <div>
      <label htmlFor={`meta-${key}`} className={LABEL_CLASS}>{label}</label>
      <input
        id={`meta-${key}`}
        value={meta?.[key] ?? ""}
        disabled={!meta || stripAll}
        onChange={(e) => setMeta((m) => (m ? { ...m, [key]: e.target.value } : m))}
        className={`mt-1 ${SELECT_CLASS}`}
      />
    </div>
  );

  return (
    <Shell counterKey={counterKey}>
      <UploadZone files={files} onFilesChange={(f) => { setFiles(f); setError(""); if (f.length === 0) setMeta(null); }} accept=".pdf,application/pdf" allowedKinds={PDF_KINDS} maxBytes={25 * 1024 * 1024} maxFiles={1} multiple={false} label="Choose a PDF to inspect" hint="One PDF, up to 25 MB. Drop, paste (Ctrl+V), or browse." />
      <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Edited in your browser — your file never leaves this device.</p>
      {meta && (
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {field("title", "Title")}
          {field("author", "Author")}
          {field("subject", "Subject")}
          {field("keywords", "Keywords (comma-separated)")}
          {field("creator", "Creator (application)")}
          {field("producer", "Producer")}
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2 font-bold text-red-700 sm:col-span-2 dark:text-red-400">
            <input type="checkbox" checked={stripAll} onChange={(e) => setStripAll(e.target.checked)} className="h-5 w-5" />
            Remove all metadata (also strips the hidden XMP packet)
          </label>
        </div>
      )}
      {files[0] && meta && (
        <div className="mt-5">
          <Button type="button" variant="accent" onClick={() => void save()} disabled={busy}>
            {busy && <Loader2 className="animate-spin" size={20} aria-hidden="true" />}
            {busy ? "Saving…" : "Save metadata"}
          </Button>
        </div>
      )}
      <ErrorBox error={error} />
    </Shell>
  );
}

// ---------------- Text to PDF ----------------

export function TextToPdfTool() {
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const [markdown, setMarkdown] = useState(false);
  const [fontSize, setFontSize] = useState("12");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [counterKey, setCounterKey] = useState(0);
  const [result, setResult] = useState<{ url: string; name: string; size: number } | null>(null);

  const reset = () => {
    if (result?.url.startsWith("blob:")) URL.revokeObjectURL(result.url);
    setResult(null);
    setError("");
  };

  const create = async () => {
    if (!text.trim()) {
      setError("Type or paste some text first.");
      return;
    }
    if (text.length > 200_000) {
      setError("That text is too long — keep it under about 200,000 characters.");
      return;
    }
    setError("");
    setBusy(true);
    const blocked = await countToolUse("text-to-pdf");
    if (blocked) {
      setError(blocked);
      setBusy(false);
      return;
    }
    try {
      const out = await textToPdf(text, { title: title.trim() || undefined, markdown, fontSize: Number(fontSize) });
      const blob = new Blob([out as unknown as BlobPart], { type: "application/pdf" });
      const name = (title.trim() || "document").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").toLowerCase() || "document";
      const filename = `${name}.pdf`;
      setResult({ url: URL.createObjectURL(blob), name: filename, size: blob.size });
      setCounterKey((k) => k + 1);
      void saveToHistory("text-to-pdf", filename, blob);
      downloadBlob(blob, filename);
    } catch (err) {
      void refundToolUse("text-to-pdf");
      setError(err instanceof Error ? err.message : "Could not create the PDF.");
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <ToolResult tool="text-to-pdf" resultLabel="Your PDF" name={result.name} size={result.size} url={result.url} note="Built in your browser — nothing was uploaded." onReset={reset} />
    );
  }

  const counts = countWords(text);
  return (
    <Shell counterKey={counterKey}>
      <p className="text-sm text-slate-600 dark:text-slate-300">Nothing to upload — the PDF is built in your browser from the text below.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="ttp-title" className={LABEL_CLASS}>Document title (optional)</label>
          <input id="ttp-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="My document" className={`mt-1 ${SELECT_CLASS}`} />
        </div>
        <div>
          <label htmlFor="ttp-size" className={LABEL_CLASS}>Text size</label>
          <select id="ttp-size" value={fontSize} onChange={(e) => setFontSize(e.target.value)} className={`mt-1 ${SELECT_CLASS}`}>
            <option value="11">Small (11 pt)</option>
            <option value="12">Normal (12 pt)</option>
            <option value="14">Large (14 pt)</option>
          </select>
        </div>
      </div>
      <label className="mt-4 flex min-h-[44px] cursor-pointer items-center gap-2 font-bold">
        <input type="checkbox" checked={markdown} onChange={(e) => setMarkdown(e.target.checked)} className="h-5 w-5" />
        Treat this as Markdown (headings, lists, bold, code blocks)
      </label>
      <label htmlFor="ttp-text" className={`${LABEL_CLASS} mt-4`}>Your text</label>
      <textarea
        id="ttp-text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={14}
        placeholder={markdown ? "# My heading\n\nSome text here.\n\n- First point\n- Second point" : "Paste or type your text here…"}
        className="mt-1 w-full rounded-lg border-2 border-[#99f6e4] bg-white px-3 py-2 dark:border-teal-800 dark:bg-slate-800"
      />
      <p className="mt-1 font-mono text-sm text-slate-600 dark:text-slate-300">
        {counts.words.toLocaleString()} words · {counts.chars.toLocaleString()} characters
      </p>
      <div className="mt-5">
        <Button type="button" variant="accent" onClick={() => void create()} disabled={busy || !text.trim()}>
          {busy && <Loader2 className="animate-spin" size={20} aria-hidden="true" />}
          {busy ? "Creating…" : "Create PDF"}
        </Button>
      </div>
      <ErrorBox error={error} />
    </Shell>
  );
}

// ---------------- PDF Inspector ----------------

export function InspectorTool() {
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [counterKey, setCounterKey] = useState(0);
  const [info, setInfo] = useState<PdfInfo | null>(null);
  const [copied, setCopied] = useState(false);
  useDroppedPdf((f) => setFiles([f]));

  const inspect = async () => {
    const file = files[0];
    if (!file) return;
    setError("");
    setBusy(true);
    const blocked = await countToolUse("pdf-inspector");
    if (blocked) {
      setError(blocked);
      setBusy(false);
      return;
    }
    try {
      const bytes = await fileToBytes(file);
      const out = await inspectPdf(bytes);
      setInfo(out);
      setCounterKey((k) => k + 1);
    } catch (err) {
      void refundToolUse("pdf-inspector");
      setError(err instanceof Error ? err.message : "Could not inspect this PDF.");
    } finally {
      setBusy(false);
    }
  };

  const reportText = () => {
    if (!info || !files[0]) return "";
    const lines = [
      `PDF Inspector report — ${files[0].name}`,
      `File size: ${formatBytes(info.fileSize)}`,
      `PDF version: ${info.version}`,
      `Pages: ${info.pageCount}`,
      "",
      "Pages:",
      ...info.pages.map((p, i) => `  Page ${i + 1}: ${p.width} x ${p.height} pt (${p.orientation})`),
      "",
      `Fonts declared: ${info.fonts.length ? info.fonts.join(", ") : "none found"}`,
      `Hidden XMP metadata packet: ${info.hasXmp ? "present" : "not present"}`,
      "",
      "Metadata:",
      `  Title: ${info.metadata.title || "(none)"}`,
      `  Author: ${info.metadata.author || "(none)"}`,
      `  Subject: ${info.metadata.subject || "(none)"}`,
      `  Keywords: ${info.metadata.keywords || "(none)"}`,
      `  Creator: ${info.metadata.creator || "(none)"}`,
      `  Producer: ${info.metadata.producer || "(none)"}`,
    ];
    return lines.join("\n");
  };

  return (
    <Shell counterKey={counterKey}>
      <UploadZone files={files} onFilesChange={(f) => { setFiles(f); setInfo(null); setError(""); }} accept=".pdf,application/pdf" allowedKinds={PDF_KINDS} maxBytes={25 * 1024 * 1024} maxFiles={1} multiple={false} label="Choose a PDF to inspect" hint="One PDF, up to 25 MB. Drop, paste (Ctrl+V), or browse." />
      <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Inspected in your browser — your file never leaves this device.</p>
      <div className="mt-5">
        <Button type="button" variant="accent" onClick={() => void inspect()} disabled={busy || files.length === 0}>
          {busy && <Loader2 className="animate-spin" size={20} aria-hidden="true" />}
          {busy ? "Inspecting…" : "Inspect PDF"}
        </Button>
      </div>
      <ErrorBox error={error} />
      {info && (
        <div className="mt-5 space-y-4" role="status">
          <dl className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-lg border border-[#99f6e4] p-3 dark:border-teal-800"><dt className="font-mono text-xs font-bold uppercase tracking-widest text-slate-500">Pages</dt><dd className="text-xl font-bold">{info.pageCount}</dd></div>
            <div className="rounded-lg border border-[#99f6e4] p-3 dark:border-teal-800"><dt className="font-mono text-xs font-bold uppercase tracking-widest text-slate-500">File size</dt><dd className="text-xl font-bold">{formatBytes(info.fileSize)}</dd></div>
            <div className="rounded-lg border border-[#99f6e4] p-3 dark:border-teal-800"><dt className="font-mono text-xs font-bold uppercase tracking-widest text-slate-500">PDF version</dt><dd className="text-xl font-bold">{info.version}</dd></div>
            <div className="rounded-lg border border-[#99f6e4] p-3 dark:border-teal-800"><dt className="font-mono text-xs font-bold uppercase tracking-widest text-slate-500">Hidden XMP packet</dt><dd className="text-xl font-bold">{info.hasXmp ? "Present" : "Not present"}</dd></div>
          </dl>
          <div>
            <h3 className="font-bold">Page sizes</h3>
            <ul className="mt-1 list-disc pl-6 text-slate-700 dark:text-slate-200">
              {info.pages.slice(0, 20).map((p, i) => (
                <li key={i}>Page {i + 1}: {p.width} × {p.height} pt — {p.orientation}</li>
              ))}
              {info.pages.length > 20 && <li>…and {info.pages.length - 20} more pages</li>}
            </ul>
          </div>
          <div>
            <h3 className="font-bold">Fonts declared in the file</h3>
            <p className="mt-1 text-slate-700 dark:text-slate-200">{info.fonts.length ? info.fonts.join(", ") : "No font names found — the pages may be images."}</p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">These are the font names the file declares. A font may be listed but only partly embedded.</p>
          </div>
          <div>
            <h3 className="font-bold">Metadata</h3>
            <dl className="mt-1 space-y-1 text-slate-700 dark:text-slate-200">
              <div className="flex gap-2"><dt className="font-semibold">Title:</dt><dd>{info.metadata.title || "(none)"}</dd></div>
              <div className="flex gap-2"><dt className="font-semibold">Author:</dt><dd>{info.metadata.author || "(none)"}</dd></div>
              <div className="flex gap-2"><dt className="font-semibold">Subject:</dt><dd>{info.metadata.subject || "(none)"}</dd></div>
              <div className="flex gap-2"><dt className="font-semibold">Keywords:</dt><dd>{info.metadata.keywords || "(none)"}</dd></div>
              <div className="flex gap-2"><dt className="font-semibold">Creator:</dt><dd>{info.metadata.creator || "(none)"}</dd></div>
              <div className="flex gap-2"><dt className="font-semibold">Producer:</dt><dd>{info.metadata.producer || "(none)"}</dd></div>
            </dl>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={async () => { try { await navigator.clipboard.writeText(reportText()); setCopied(true); window.setTimeout(() => setCopied(false), 2000); } catch { setError("Copy was blocked by the browser."); } }}>
              {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />} {copied ? "Copied" : "Copy report"}
            </Button>
            <Button type="button" variant="accent" onClick={() => downloadBlob(new Blob([reportText()], { type: "text/plain" }), (files[0]?.name.replace(/\.pdf$/i, "") ?? "pdf") + "-inspector-report.txt")}>
              <Download size={18} aria-hidden="true" /> Download report (.txt)
            </Button>
          </div>
        </div>
      )}
    </Shell>
  );
}
