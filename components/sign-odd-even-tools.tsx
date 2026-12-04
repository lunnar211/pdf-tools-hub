// Sign PDF (draw or type a signature, place it on a page) and
// Odd / even pages (extract odd/even, or merge front & back scans).
"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2, AlertTriangle, Eraser } from "lucide-react";
import { Button } from "./ui/button";
import { UploadZone } from "./upload-zone";
import { LimitCounter } from "./limit-counter";
import { ToolResult } from "./tool-result";
import { PDF_KINDS } from "@/lib/file-detect";
import { fileToBytes } from "@/lib/pdf-client";
import { countToolUse, refundToolUse, downloadBlob, saveToHistory } from "@/lib/client-tool";
import { signPdf, oddEvenPages, interleavePdfs } from "@/lib/pdf-tools-core";
import { takeDroppedFile } from "@/lib/dropped-file";

const SELECT_CLASS =
  "min-h-[44px] w-full rounded-lg border-2 border-[#99f6e4] bg-white px-3 py-2 text-slate-900 dark:border-teal-800 dark:bg-slate-800 dark:text-white";
const LABEL_CLASS = "block font-bold text-slate-900 dark:text-white";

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

// ---------------- Sign PDF ----------------

type PositionKey = "bottom-right" | "bottom-left" | "bottom-center" | "top-right" | "top-left";

function positionToXY(pos: PositionKey, pw: number, ph: number, w: number, h: number): { x: number; y: number } {
  const margin = 36;
  const x =
    pos === "bottom-right" || pos === "top-right" ? pw - margin - w
    : pos === "bottom-left" || pos === "top-left" ? margin
    : pw / 2 - w / 2;
  const y = pos.startsWith("top") ? ph - margin - h : margin;
  return { x, y };
}

export function SignPdfTool() {
  const [files, setFiles] = useState<File[]>([]);
  const [pageCount, setPageCount] = useState(0);
  const [pageSize, setPageSize] = useState({ w: 595, h: 842 });
  const [pageIndex, setPageIndex] = useState(0);
  const [position, setPosition] = useState<PositionKey>("bottom-right");
  const [typedName, setTypedName] = useState("");
  const [hasDrawing, setHasDrawing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [counterKey, setCounterKey] = useState(0);
  const [result, setResult] = useState<{ url: string; name: string; size: number } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      const f = takeDroppedFile();
      if (f && f.type === "application/pdf") setFiles([f]);
    }, 0);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    const file = files[0];
    if (!file) return;
    let alive = true;
    (async () => {
      const { PDFDocument } = await import("pdf-lib");
      const bytes = await fileToBytes(file);
      const doc = await PDFDocument.load(bytes);
      if (!alive) return;
      setPageCount(doc.getPageCount());
      const { width, height } = doc.getPages()[0].getSize();
      setPageSize({ w: width, h: height });
      setPageIndex(0);
    })().catch(() => {
      if (alive) setError("Could not read this PDF.");
    });
    return () => {
      alive = false;
    };
  }, [files]);

  const clearPad = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawing(false);
  };

  const pointerPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    lastRef.current = pointerPos(e);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !lastRef.current) return;
    const pos = pointerPos(e);
    const scaleX = canvas.width / canvas.getBoundingClientRect().width;
    const scaleY = canvas.height / canvas.getBoundingClientRect().height;
    ctx.strokeStyle = "#1e3a8a";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(lastRef.current.x * scaleX, lastRef.current.y * scaleY);
    ctx.lineTo(pos.x * scaleX, pos.y * scaleY);
    ctx.stroke();
    lastRef.current = pos;
    setHasDrawing(true);
  };

  const reset = () => {
    if (result?.url.startsWith("blob:")) URL.revokeObjectURL(result.url);
    setResult(null);
    setFiles([]);
    setError("");
    clearPad();
  };

  const sign = async () => {
    const file = files[0];
    if (!file) return;
    if (!hasDrawing && !typedName.trim()) {
      setError("Draw your signature on the pad, or type your name, first.");
      return;
    }
    setError("");
    setBusy(true);
    const blocked = await countToolUse("sign-pdf");
    if (blocked) {
      setError(blocked);
      setBusy(false);
      return;
    }
    try {
      const bytes = await fileToBytes(file);
      const sigW = 180;
      const sigH = 60;
      const { x, y } = positionToXY(position, pageSize.w, pageSize.h, sigW, sigH);
      let out: Uint8Array;
      if (hasDrawing && canvasRef.current) {
        const pngBlob = await new Promise<Blob | null>((res) => canvasRef.current!.toBlob(res, "image/png"));
        if (!pngBlob) throw new Error("Could not read the drawn signature.");
        const imageBytes = new Uint8Array(await pngBlob.arrayBuffer());
        out = await signPdf(bytes, { pageIndex, x, y, width: sigW, height: sigH, imageBytes });
      } else {
        out = await signPdf(bytes, { pageIndex, x, y, width: sigW, height: sigH, typedText: typedName });
      }
      const blob = new Blob([out as unknown as BlobPart], { type: "application/pdf" });
      const name = file.name.replace(/\.pdf$/i, "") + "-signed.pdf";
      setResult({ url: URL.createObjectURL(blob), name, size: blob.size });
      setCounterKey((k) => k + 1);
      void saveToHistory("sign-pdf", name, blob);
      downloadBlob(blob, name);
    } catch (err) {
      void refundToolUse("sign-pdf");
      setError(err instanceof Error ? err.message : "Could not sign this PDF.");
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <ToolResult tool="sign-pdf" resultLabel="Your signed PDF" name={result.name} size={result.size} url={result.url} note="Signed in your browser — your file never left this device. This is a visible signature image, not a certified digital signature." onReset={reset} />
    );
  }

  return (
    <Shell counterKey={counterKey}>
      <UploadZone files={files} onFilesChange={(f) => { setFiles(f); setError(""); if (f.length === 0) setPageCount(0); }} accept=".pdf,application/pdf" allowedKinds={PDF_KINDS} maxBytes={25 * 1024 * 1024} maxFiles={1} multiple={false} label="Choose a PDF to sign" hint="One PDF, up to 25 MB. Drop, paste (Ctrl+V), or browse." />
      <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Signed in your browser — your file never leaves this device. This places a visible signature image; it is not a certified digital signature.</p>
      {files[0] && pageCount > 0 && (
        <>
          <div className="mt-5">
            <p className={LABEL_CLASS}>Draw your signature</p>
            <canvas
              ref={canvasRef}
              width={600}
              height={200}
              aria-label="Signature drawing pad"
              className="mt-1 w-full touch-none rounded-lg border-2 border-[#99f6e4] bg-white dark:border-teal-800 dark:bg-slate-800"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={() => { drawingRef.current = false; lastRef.current = null; }}
              onPointerLeave={() => { drawingRef.current = false; lastRef.current = null; }}
            />
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <Button type="button" onClick={clearPad}>
                <Eraser size={18} aria-hidden="true" /> Clear drawing
              </Button>
              <span className="text-sm text-slate-600 dark:text-slate-300">or type your name instead:</span>
            </div>
            <label htmlFor="sign-name" className={`${LABEL_CLASS} mt-3`}>Type your name (script style)</label>
            <input id="sign-name" value={typedName} onChange={(e) => setTypedName(e.target.value)} placeholder="Dipesh Karki" className={`mt-1 ${SELECT_CLASS}`} />
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="sign-page" className={LABEL_CLASS}>Page to sign</label>
              <select id="sign-page" value={pageIndex} onChange={(e) => setPageIndex(Number(e.target.value))} className={`mt-1 ${SELECT_CLASS}`}>
                {Array.from({ length: pageCount }, (_, i) => (
                  <option key={i} value={i}>Page {i + 1} of {pageCount}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="sign-position" className={LABEL_CLASS}>Position on the page</label>
              <select id="sign-position" value={position} onChange={(e) => setPosition(e.target.value as PositionKey)} className={`mt-1 ${SELECT_CLASS}`}>
                <option value="bottom-right">Bottom right</option>
                <option value="bottom-left">Bottom left</option>
                <option value="bottom-center">Bottom centre</option>
                <option value="top-right">Top right</option>
                <option value="top-left">Top left</option>
              </select>
            </div>
          </div>
          <div className="mt-5">
            <Button type="button" variant="accent" onClick={() => void sign()} disabled={busy}>
              {busy && <Loader2 className="animate-spin" size={20} aria-hidden="true" />}
              {busy ? "Signing…" : "Add signature"}
            </Button>
          </div>
        </>
      )}
      <ErrorBox error={error} />
    </Shell>
  );
}

// ---------------- Odd / even pages ----------------

export function OddEvenTool() {
  const [files, setFiles] = useState<File[]>([]);
  const [secondFiles, setSecondFiles] = useState<File[]>([]);
  const [mode, setMode] = useState<"odd" | "even" | "interleave">("odd");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [counterKey, setCounterKey] = useState(0);
  const [result, setResult] = useState<{ url: string; name: string; size: number } | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      const f = takeDroppedFile();
      if (f && f.type === "application/pdf") setFiles([f]);
    }, 0);
    return () => window.clearTimeout(t);
  }, []);

  const reset = () => {
    if (result?.url.startsWith("blob:")) URL.revokeObjectURL(result.url);
    setResult(null);
    setFiles([]);
    setSecondFiles([]);
    setError("");
  };

  const apply = async () => {
    const file = files[0];
    if (!file) return;
    if (mode === "interleave" && !secondFiles[0]) {
      setError("Add the second PDF (the back pages) to merge.");
      return;
    }
    setError("");
    setBusy(true);
    const blocked = await countToolUse("odd-even-pages");
    if (blocked) {
      setError(blocked);
      setBusy(false);
      return;
    }
    try {
      const bytes = await fileToBytes(file);
      let out: Uint8Array;
      let suffix: string;
      if (mode === "interleave") {
        const bBytes = await fileToBytes(secondFiles[0]);
        out = await interleavePdfs(bytes, bBytes);
        suffix = "-merged";
      } else {
        out = await oddEvenPages(bytes, mode);
        suffix = mode === "odd" ? "-odd-pages" : "-even-pages";
      }
      const blob = new Blob([out as unknown as BlobPart], { type: "application/pdf" });
      const name = file.name.replace(/\.pdf$/i, "") + suffix + ".pdf";
      setResult({ url: URL.createObjectURL(blob), name, size: blob.size });
      setCounterKey((k) => k + 1);
      void saveToHistory("odd-even-pages", name, blob);
      downloadBlob(blob, name);
    } catch (err) {
      void refundToolUse("odd-even-pages");
      setError(err instanceof Error ? err.message : "Could not process this PDF.");
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <ToolResult tool="odd-even-pages" resultLabel="Your PDF" name={result.name} size={result.size} url={result.url} note="Made in your browser — your files never left this device." onReset={reset} />
    );
  }

  return (
    <Shell counterKey={counterKey}>
      <UploadZone files={files} onFilesChange={(f) => { setFiles(f); setError(""); }} accept=".pdf,application/pdf" allowedKinds={PDF_KINDS} maxBytes={25 * 1024 * 1024} maxFiles={1} multiple={false} label="Choose a PDF" hint="One PDF, up to 25 MB. Drop, paste (Ctrl+V), or browse." />
      <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Made in your browser — your files never leave this device.</p>
      <div className="mt-4">
        <label htmlFor="oe-mode" className={LABEL_CLASS}>What to do</label>
        <select id="oe-mode" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} className={`mt-1 ${SELECT_CLASS}`}>
          <option value="odd">Keep only odd pages (1, 3, 5…)</option>
          <option value="even">Keep only even pages (2, 4, 6…)</option>
          <option value="interleave">Merge front &amp; back scans (interleave two PDFs)</option>
        </select>
      </div>
      {mode === "interleave" && (
        <div className="mt-4">
          <p className="mb-2 font-bold text-slate-900 dark:text-white">Second PDF — the back pages</p>
          <UploadZone files={secondFiles} onFilesChange={setSecondFiles} accept=".pdf,application/pdf" allowedKinds={PDF_KINDS} maxBytes={25 * 1024 * 1024} maxFiles={1} multiple={false} label="Choose the second PDF" hint="One PDF, up to 25 MB." />
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Pages are interleaved: front page 1, back page 1, front page 2, back page 2…</p>
        </div>
      )}
      <div className="mt-5">
        <Button type="button" variant="accent" onClick={() => void apply()} disabled={busy || files.length === 0}>
          {busy && <Loader2 className="animate-spin" size={20} aria-hidden="true" />}
          {busy ? "Working…" : "Apply"}
        </Button>
      </div>
      <ErrorBox error={error} />
    </Shell>
  );
}
