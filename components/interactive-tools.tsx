// Interactive browser tools: Redact (flatten marked pages to images),
// Compare PDFs (pixel diff per page), Annotate (burn marks in), and
// PDF Viewer (fullscreen reading with keyboard navigation).
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, AlertTriangle, Download, Maximize, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "./ui/button";
import { UploadZone } from "./upload-zone";
import { LimitCounter } from "./limit-counter";
import { ToolResult } from "./tool-result";
import { PDF_KINDS } from "@/lib/file-detect";
import { fileToBytes, loadPdfjs } from "@/lib/pdf-client";
import { countToolUse, refundToolUse, downloadBlob, saveToHistory } from "@/lib/client-tool";
import { annotatePdf, type Annotation } from "@/lib/pdf-tools-core";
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

type PageImage = { img: string; wPt: number; hPt: number; displayW: number; displayH: number };

async function renderPages(file: File, displayW = 700): Promise<PageImage[]> {
  const bytes = await fileToBytes(file);
  const pdfjs = await loadPdfjs();
  const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  const out: PageImage[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const base = page.getViewport({ scale: 1 });
    const scale = displayW / base.width;
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available in this browser.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, viewport }).promise;
    out.push({ img: canvas.toDataURL("image/png"), wPt: base.width, hPt: base.height, displayW: canvas.width, displayH: canvas.height });
  }
  return out;
}

function useDroppedPdf(onFile: (f: File) => void) {
  useEffect(() => {
    const f = takeDroppedFile();
    if (f && f.type === "application/pdf") onFile(f);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

// ---------------- Redact PDF ----------------

type Rect = { x: number; y: number; w: number; h: number }; // PDF points, origin bottom-left

export function RedactTool() {
  const [files, setFiles] = useState<File[]>([]);
  const [pages, setPages] = useState<PageImage[] | null>(null);
  const [rects, setRects] = useState<Record<number, Rect[]>>({});
  const [term, setTerm] = useState("");
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [error, setError] = useState("");
  const [counterKey, setCounterKey] = useState(0);
  const [result, setResult] = useState<{ url: string; name: string; size: number } | null>(null);
  const dragRef = useRef<{ page: number; x: number; y: number } | null>(null);
  const [draft, setDraft] = useState<{ page: number; x: number; y: number; w: number; h: number } | null>(null);
  useDroppedPdf((f) => setFiles([f]));

  useEffect(() => {
    const file = files[0];
    if (!file) return;
    let alive = true;
    // Kick the render off from an async callback (the repo's convention
    // for effects that must set state — see the lint rule).
    const t = window.setTimeout(() => {
      setBusy(true);
      setProgressText("Reading pages…");
      renderPages(file)
        .then((p) => {
          if (alive) setPages(p);
        })
        .catch((err: unknown) => {
          if (alive) setError(err instanceof Error ? err.message : "Could not read this PDF.");
        })
        .finally(() => {
          if (alive) {
            setBusy(false);
            setProgressText("");
          }
        });
    }, 0);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [files]);

  const displayToPdf = (page: PageImage, dx: number, dy: number, dw: number, dh: number): Rect => ({
    x: (dx / page.displayW) * page.wPt,
    y: page.hPt - ((dy + dh) / page.displayH) * page.hPt,
    w: (dw / page.displayW) * page.wPt,
    h: (dh / page.displayH) * page.hPt,
  });

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>, pageIdx: number) => {
    const rect = e.currentTarget.getBoundingClientRect();
    dragRef.current = { page: pageIdx, x: e.clientX - rect.left, y: e.clientY - rect.top };
    setDraft({ page: pageIdx, x: e.clientX - rect.left, y: e.clientY - rect.top, w: 0, h: 0 });
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>, pageIdx: number) => {
    if (!dragRef.current || dragRef.current.page !== pageIdx) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.min(dragRef.current.x, e.clientX - rect.left);
    const y = Math.min(dragRef.current.y, e.clientY - rect.top);
    const w = Math.abs(e.clientX - rect.left - dragRef.current.x);
    const h = Math.abs(e.clientY - rect.top - dragRef.current.y);
    setDraft({ page: pageIdx, x, y, w, h });
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>, pageIdx: number) => {
    if (!draft || draft.page !== pageIdx || draft.w < 4 || draft.h < 4) {
      dragRef.current = null;
      setDraft(null);
      return;
    }
    const page = pages?.[pageIdx];
    if (!page) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = page.displayW / rect.width;
    const scaleY = page.displayH / rect.height;
    const r = displayToPdf(page, draft.x * scaleX, draft.y * scaleY, draft.w * scaleX, draft.h * scaleY);
    setRects((cur) => ({ ...cur, [pageIdx]: [...(cur[pageIdx] ?? []), r] }));
    dragRef.current = null;
    setDraft(null);
  };

  const findTerm = async () => {
    const file = files[0];
    if (!file || !term.trim() || !pages) return;
    setBusy(true);
    setProgressText("Searching…");
    try {
      const bytes = await fileToBytes(file);
      const pdfjs = await loadPdfjs();
      const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
      const found: Record<number, Rect[]> = {};
      const needle = term.trim().toLowerCase();
      for (let p = 1; p <= doc.numPages; p++) {
        const page = await doc.getPage(p);
        const tc = await page.getTextContent();
        for (const item of tc.items) {
          if (!("str" in item) || !item.str.toLowerCase().includes(needle)) continue;
          const t = (item as { transform?: number[]; width?: number; height?: number }).transform;
          const w = (item as { width?: number }).width ?? 0;
          const h = (item as { height?: number }).height ?? 12;
          if (!t) continue;
          const x = t[4];
          const yTop = t[5];
          found[p - 1] = [...(found[p - 1] ?? []), { x: x - 2, y: yTop - h - 2, w: w + 4, h: h + 4 }];
        }
      }
      const total = Object.values(found).flat().length;
      if (total === 0) {
        setError(`"${term.trim()}" was not found in the text layer. Try drawing boxes by hand instead.`);
      } else {
        setRects((cur) => {
          const next = { ...cur };
          for (const [k, v] of Object.entries(found)) next[Number(k)] = [...(next[Number(k)] ?? []), ...v];
          return next;
        });
        setError("");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed.");
    } finally {
      setBusy(false);
      setProgressText("");
    }
  };

  const totalRects = Object.values(rects).flat().length;

  const redact = async () => {
    const file = files[0];
    if (!file || !pages || totalRects === 0) return;
    setError("");
    setBusy(true);
    setProgressText("Checking your daily limit…");
    const blocked = await countToolUse("redact-pdf");
    if (blocked) {
      setError(blocked);
      setBusy(false);
      return;
    }
    try {
      const bytes = await fileToBytes(file);
      const { PDFDocument } = await import("pdf-lib");
      const src = await PDFDocument.load(bytes);
      const out = await PDFDocument.create();
      const pdfjs = await loadPdfjs();
      const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
      for (let i = 0; i < pages.length; i++) {
        const pageInfo = pages[i];
        const pageRects = rects[i] ?? [];
        if (pageRects.length === 0) {
          const [p] = await out.copyPages(src, [i]);
          out.addPage(p);
          continue;
        }
        // Flatten: render the page to an image, paint the black boxes on
        // it, and embed the image as the whole page. The original text
        // layer is gone from this page — truly redacted, not covered up.
        setProgressText(`Flattening page ${i + 1} of ${pages.length}…`);
        const page = await doc.getPage(i + 1);
        const scale = 2;
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas is not available in this browser.");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, viewport }).promise;
        ctx.fillStyle = "#000000";
        for (const r of pageRects) {
          const cx = (r.x / pageInfo.wPt) * canvas.width;
          const cy = ((pageInfo.hPt - r.y - r.h) / pageInfo.hPt) * canvas.height;
          const cw = (r.w / pageInfo.wPt) * canvas.width;
          const ch = (r.h / pageInfo.hPt) * canvas.height;
          ctx.fillRect(cx, cy, cw, ch);
        }
        const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.92));
        if (!blob) throw new Error("Could not flatten a page.");
        const jpg = await out.embedJpg(new Uint8Array(await blob.arrayBuffer()));
        const newPage = out.addPage([pageInfo.wPt, pageInfo.hPt]);
        newPage.drawImage(jpg, { x: 0, y: 0, width: pageInfo.wPt, height: pageInfo.hPt });
      }
      const outBytes = await out.save({ useObjectStreams: true });
      const blob = new Blob([outBytes as unknown as BlobPart], { type: "application/pdf" });
      const name = file.name.replace(/\.pdf$/i, "") + "-redacted.pdf";
      setResult({ url: URL.createObjectURL(blob), name, size: blob.size });
      setCounterKey((k) => k + 1);
      void saveToHistory("redact-pdf", name, blob);
      downloadBlob(blob, name);
    } catch (err) {
      void refundToolUse("redact-pdf");
      setError(err instanceof Error ? err.message : "Redaction failed.");
    } finally {
      setBusy(false);
      setProgressText("");
    }
  };

  const reset = () => {
    if (result?.url.startsWith("blob:")) URL.revokeObjectURL(result.url);
    setResult(null);
    setFiles([]);
    setRects({});
    setError("");
  };

  if (result) {
    return (
      <ToolResult tool="redact-pdf" resultLabel="Your redacted PDF" name={result.name} size={result.size} url={result.url} note="Marked pages were flattened to images — the hidden text is truly gone from those pages. Unmarked pages are unchanged." onReset={reset} />
    );
  }

  return (
    <Shell counterKey={counterKey}>
      <UploadZone files={files} onFilesChange={(f) => { setFiles(f); setError(""); if (f.length === 0) { setPages(null); setRects({}); } }} accept=".pdf,application/pdf" allowedKinds={PDF_KINDS} maxBytes={25 * 1024 * 1024} maxFiles={1} multiple={false} label="Choose a PDF to redact" hint="One PDF, up to 25 MB. Drop, paste (Ctrl+V), or browse." />
      <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Redacted in your browser — your file never leaves this device. Marked pages are flattened to images, so the hidden text is truly gone.</p>
      {files[0] && pages && (
        <>
          <div className="mt-4 flex flex-wrap gap-2">
            <label htmlFor="redact-term" className="sr-only">Word to find and redact</label>
            <input id="redact-term" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Word to find, e.g. a name" className="min-h-[44px] flex-1 rounded-lg border-2 border-[#99f6e4] bg-white px-3 py-2 dark:border-teal-800 dark:bg-slate-800" />
            <Button type="button" onClick={() => void findTerm()} disabled={busy || !term.trim()}>Find &amp; mark</Button>
            <Button type="button" onClick={() => setRects({})}>Clear all marks</Button>
          </div>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Or drag a box over any area to hide it. {totalRects} {totalRects === 1 ? "area" : "areas"} marked.</p>
          <div className="mt-4 space-y-6">
            {pages.map((page, i) => (
              <div key={i}>
                <p className="mb-1 font-bold">Page {i + 1}</p>
                <div
                  className="relative touch-none select-none overflow-hidden rounded-lg border-2 border-[#99f6e4] dark:border-teal-800"
                  onPointerDown={(e) => onPointerDown(e, i)}
                  onPointerMove={(e) => onPointerMove(e, i)}
                  onPointerUp={(e) => onPointerUp(e, i)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={page.img} alt={`Page ${i + 1}`} className="block w-full" draggable={false} />
                  {(rects[i] ?? []).map((r, j) => (
                    <span
                      key={j}
                      className="absolute bg-black"
                      style={{
                        left: `${(r.x / page.wPt) * 100}%`,
                        top: `${((page.hPt - r.y - r.h) / page.hPt) * 100}%`,
                        width: `${(r.w / page.wPt) * 100}%`,
                        height: `${(r.h / page.hPt) * 100}%`,
                      }}
                    />
                  ))}
                  {draft && draft.page === i && (
                    <span className="absolute border-2 border-dashed border-red-600 bg-black/60" style={{ left: draft.x, top: draft.y, width: draft.w, height: draft.h }} />
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-5">
            <Button type="button" variant="accent" onClick={() => void redact()} disabled={busy || totalRects === 0}>
              {busy && <Loader2 className="animate-spin" size={20} aria-hidden="true" />}
              {busy ? "Redacting…" : `Redact ${totalRects} ${totalRects === 1 ? "area" : "areas"}`}
            </Button>
            {busy && progressText && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300" role="status" aria-live="polite">{progressText}</p>}
          </div>
        </>
      )}
      <ErrorBox error={error} />
    </Shell>
  );
}

// ---------------- Compare PDFs ----------------

type CompareRow = { page: number; score: number; aImg: string; bImg: string; diffImg: string };

export function CompareTool() {
  const [filesA, setFilesA] = useState<File[]>([]);
  const [filesB, setFilesB] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [error, setError] = useState("");
  const [counterKey, setCounterKey] = useState(0);
  const [rows, setRows] = useState<CompareRow[] | null>(null);
  const [extra, setExtra] = useState("");
  const [selected, setSelected] = useState(0);
  useDroppedPdf((f) => setFilesA([f]));

  const compare = async () => {
    if (!filesA[0] || !filesB[0]) return;
    setError("");
    setBusy(true);
    const blocked = await countToolUse("compare-pdfs");
    if (blocked) {
      setError(blocked);
      setBusy(false);
      return;
    }
    try {
      const pdfjs = await loadPdfjs();
      const loadDoc = async (f: File) => {
        const bytes = await fileToBytes(f);
        return pdfjs.getDocument({ data: bytes.slice() }).promise;
      };
      const docA = await loadDoc(filesA[0]);
      const docB = await loadDoc(filesB[0]);
      const n = Math.min(docA.numPages, docB.numPages);
      const out: CompareRow[] = [];
      for (let p = 1; p <= n; p++) {
        setProgressText(`Comparing page ${p} of ${n}…`);
        const render = async (doc: Awaited<ReturnType<typeof loadDoc>>, pageNo: number) => {
          const page = await doc.getPage(pageNo);
          const viewport = page.getViewport({ scale: 1.2 });
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(viewport.width);
          canvas.height = Math.round(viewport.height);
          const ctx = canvas.getContext("2d")!;
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvas, viewport }).promise;
          return canvas;
        };
        const ca = await render(docA, p);
        const cb = await render(docB, p);
        const w = Math.min(ca.width, cb.width);
        const h = Math.min(ca.height, cb.height);
        const ctxA = ca.getContext("2d")!;
        const ctxB = cb.getContext("2d")!;
        const da = ctxA.getImageData(0, 0, w, h).data;
        const db = ctxB.getImageData(0, 0, w, h).data;
        const diffCanvas = document.createElement("canvas");
        diffCanvas.width = w;
        diffCanvas.height = h;
        const diffCtx = diffCanvas.getContext("2d")!;
        const diffImg = diffCtx.createImageData(w, h);
        let changed = 0;
        const totalPx = w * h;
        for (let i = 0; i < totalPx; i++) {
          const o = i * 4;
          const d = Math.abs(da[o] - db[o]) + Math.abs(da[o + 1] - db[o + 1]) + Math.abs(da[o + 2] - db[o + 2]);
          if (d > 90) {
            changed++;
            diffImg.data[o] = 220;
            diffImg.data[o + 1] = 38;
            diffImg.data[o + 2] = 38;
            diffImg.data[o + 3] = 255;
          } else {
            diffImg.data[o] = 255;
            diffImg.data[o + 1] = 255;
            diffImg.data[o + 2] = 255;
            diffImg.data[o + 3] = 255;
          }
        }
        diffCtx.putImageData(diffImg, 0, 0);
        out.push({
          page: p,
          score: Math.round((changed / totalPx) * 1000) / 10,
          aImg: ca.toDataURL("image/png"),
          bImg: cb.toDataURL("image/png"),
          diffImg: diffCanvas.toDataURL("image/png"),
        });
      }
      setRows(out);
      setSelected(0);
      setExtra(
        docA.numPages === docB.numPages
          ? ""
          : docA.numPages > docB.numPages
            ? `The first PDF has ${docA.numPages - docB.numPages} extra page(s) at the end.`
            : `The second PDF has ${docB.numPages - docA.numPages} extra page(s) at the end.`,
      );
      setCounterKey((k) => k + 1);
    } catch (err) {
      void refundToolUse("compare-pdfs");
      setError(err instanceof Error ? err.message : "Comparison failed.");
    } finally {
      setBusy(false);
      setProgressText("");
    }
  };

  return (
    <Shell counterKey={counterKey}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="mb-2 font-bold text-slate-900 dark:text-white">First PDF</p>
          <UploadZone files={filesA} onFilesChange={(f) => { setFilesA(f); setRows(null); }} accept=".pdf,application/pdf" allowedKinds={PDF_KINDS} maxBytes={25 * 1024 * 1024} maxFiles={1} multiple={false} label="Choose the first PDF" hint="One PDF, up to 25 MB." />
        </div>
        <div>
          <p className="mb-2 font-bold text-slate-900 dark:text-white">Second PDF</p>
          <UploadZone files={filesB} onFilesChange={(f) => { setFilesB(f); setRows(null); }} accept=".pdf,application/pdf" allowedKinds={PDF_KINDS} maxBytes={25 * 1024 * 1024} maxFiles={1} multiple={false} label="Choose the second PDF" hint="One PDF, up to 25 MB." />
        </div>
      </div>
      <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Compared in your browser — your files never leave this device. The score is the share of pixels that differ between the two rendered pages.</p>
      <div className="mt-5">
        <Button type="button" variant="accent" onClick={() => void compare()} disabled={busy || !filesA[0] || !filesB[0]}>
          {busy && <Loader2 className="animate-spin" size={20} aria-hidden="true" />}
          {busy ? "Comparing…" : "Compare PDFs"}
        </Button>
        {busy && progressText && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300" role="status" aria-live="polite">{progressText}</p>}
      </div>
      <ErrorBox error={error} />
      {rows && (
        <div className="mt-5" role="status">
          {extra && <p className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">{extra}</p>}
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b-2 border-[#99f6e4] dark:border-teal-800">
                <th className="py-2 pr-2">Page</th>
                <th className="py-2 pr-2">Changed</th>
                <th className="py-2">Verdict</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.page} className={`cursor-pointer border-b border-[#f0fdfa] hover:bg-[#f0fdfa] dark:border-teal-950 dark:hover:bg-teal-950 ${i === selected ? "bg-[#f0fdfa] dark:bg-teal-950" : ""}`} onClick={() => setSelected(i)}>
                  <td className="py-2 pr-2 font-mono font-bold">{r.page}</td>
                  <td className="py-2 pr-2 font-mono">{r.score}%</td>
                  <td className="py-2">{r.score === 0 ? "Identical" : r.score < 1 ? "Small change" : r.score < 10 ? "Changed" : "Very different"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows[selected] && (
            <div className="mt-4">
              <p className="font-bold">Page {rows[selected].page} — differences in red</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={rows[selected].diffImg} alt={`Differences on page ${rows[selected].page}`} className="mt-2 w-full rounded-lg border-2 border-[#99f6e4] bg-white dark:border-teal-800" />
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="text-sm font-bold">First PDF</p>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={rows[selected].aImg} alt={`First PDF, page ${rows[selected].page}`} className="mt-1 w-full rounded-lg border border-[#99f6e4] bg-white dark:border-teal-800" />
                </div>
                <div>
                  <p className="text-sm font-bold">Second PDF</p>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={rows[selected].bImg} alt={`Second PDF, page ${rows[selected].page}`} className="mt-1 w-full rounded-lg border border-[#99f6e4] bg-white dark:border-teal-800" />
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </Shell>
  );
}

// ---------------- Annotate PDF ----------------

type MarkMode = "highlight" | "underline" | "rect" | "text";

const MARK_COLORS: Record<MarkMode, string> = {
  highlight: "#facc15",
  underline: "#dc2626",
  rect: "#2563eb",
  text: "#dc2626",
};

export function AnnotateTool() {
  const [files, setFiles] = useState<File[]>([]);
  const [pages, setPages] = useState<PageImage[] | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [mode, setMode] = useState<MarkMode>("highlight");
  const [noteText, setNoteText] = useState("");
  const [marks, setMarks] = useState<Annotation[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [counterKey, setCounterKey] = useState(0);
  const [result, setResult] = useState<{ url: string; name: string; size: number } | null>(null);
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const [draft, setDraft] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  useDroppedPdf((f) => setFiles([f]));

  useEffect(() => {
    const file = files[0];
    if (!file) return;
    let alive = true;
    renderPages(file)
      .then((p) => {
        if (alive) {
          setPages(p);
          setPageIndex(0);
        }
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : "Could not read this PDF.");
      });
    return () => {
      alive = false;
    };
  }, [files]);

  const addMarkFromDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draft || !pages) return;
    const page = pages[pageIndex];
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = page.displayW / rect.width;
    const scaleY = page.displayH / rect.height;
    const dx = draft.x * scaleX;
    const dy = draft.y * scaleY;
    const dw = draft.w * scaleX;
    const dh = draft.h * scaleY;
    const x = (dx / page.displayW) * page.wPt;
    const w = (dw / page.displayW) * page.wPt;
    const h = (dh / page.displayH) * page.hPt;
    const y = page.hPt - ((dy + dh) / page.displayH) * page.hPt;
    if (w < 2 || h < 2) return;
    const ann: Annotation = {
      pageIndex,
      type: mode === "text" ? "text" : mode,
      x, y, width: w, height: h,
      color: MARK_COLORS[mode],
      opacity: mode === "highlight" ? 0.4 : 1,
      text: mode === "text" ? noteText.trim() || "Note" : undefined,
    };
    setMarks((cur) => [...cur, ann]);
  };

  const save = async () => {
    const file = files[0];
    if (!file || marks.length === 0) return;
    setError("");
    setBusy(true);
    const blocked = await countToolUse("annotate-pdf");
    if (blocked) {
      setError(blocked);
      setBusy(false);
      return;
    }
    try {
      const bytes = await fileToBytes(file);
      const out = await annotatePdf(bytes, marks);
      const blob = new Blob([out as unknown as BlobPart], { type: "application/pdf" });
      const name = file.name.replace(/\.pdf$/i, "") + "-annotated.pdf";
      setResult({ url: URL.createObjectURL(blob), name, size: blob.size });
      setCounterKey((k) => k + 1);
      void saveToHistory("annotate-pdf", name, blob);
      downloadBlob(blob, name);
    } catch (err) {
      void refundToolUse("annotate-pdf");
      setError(err instanceof Error ? err.message : "Could not save the annotations.");
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    if (result?.url.startsWith("blob:")) URL.revokeObjectURL(result.url);
    setResult(null);
    setFiles([]);
    setMarks([]);
    setError("");
  };

  if (result) {
    return (
      <ToolResult tool="annotate-pdf" resultLabel="Your annotated PDF" name={result.name} size={result.size} url={result.url} note="Marks are burned into the pages as visible ink — they show in every PDF reader." onReset={reset} />
    );
  }

  const page = pages?.[pageIndex];
  const pageMarks = marks.filter((m) => m.pageIndex === pageIndex);

  return (
    <Shell counterKey={counterKey}>
      <UploadZone files={files} onFilesChange={(f) => { setFiles(f); setError(""); if (f.length === 0) { setPages(null); setMarks([]); } }} accept=".pdf,application/pdf" allowedKinds={PDF_KINDS} maxBytes={25 * 1024 * 1024} maxFiles={1} multiple={false} label="Choose a PDF to annotate" hint="One PDF, up to 25 MB. Drop, paste (Ctrl+V), or browse." />
      <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Annotated in your browser — your file never leaves this device. Marks are burned into the pages as visible ink.</p>
      {page && pages && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <label htmlFor="ann-mode" className={LABEL_CLASS}>Marking tool</label>
            <select id="ann-mode" value={mode} onChange={(e) => setMode(e.target.value as MarkMode)} className={`${SELECT_CLASS} w-auto`}>
              <option value="highlight">Highlight (yellow)</option>
              <option value="underline">Underline (red)</option>
              <option value="rect">Draw a box (blue)</option>
              <option value="text">Add a note (red text)</option>
            </select>
            {mode === "text" && (
              <input value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="Note text" aria-label="Note text" className="min-h-[44px] flex-1 rounded-lg border-2 border-[#99f6e4] bg-white px-3 py-2 dark:border-teal-800 dark:bg-slate-800" />
            )}
            <label htmlFor="ann-page" className="sr-only">Page</label>
            <select id="ann-page" value={pageIndex} onChange={(e) => setPageIndex(Number(e.target.value))} className={`${SELECT_CLASS} w-auto`}>
              {pages.map((_, i) => (
                <option key={i} value={i}>Page {i + 1} of {pages.length}</option>
              ))}
            </select>
            <Button type="button" onClick={() => setMarks((cur) => cur.filter((m) => m.pageIndex !== pageIndex))}>Clear this page</Button>
          </div>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Drag across the page to mark it. {marks.length} {marks.length === 1 ? "mark" : "marks"} on all pages.</p>
          <div
            className="relative mt-3 touch-none select-none overflow-hidden rounded-lg border-2 border-[#99f6e4] dark:border-teal-800"
            onPointerDown={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              dragRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
              setDraft({ x: e.clientX - rect.left, y: e.clientY - rect.top, w: 0, h: 0 });
            }}
            onPointerMove={(e) => {
              if (!dragRef.current) return;
              const rect = e.currentTarget.getBoundingClientRect();
              setDraft({
                x: Math.min(dragRef.current.x, e.clientX - rect.left),
                y: Math.min(dragRef.current.y, e.clientY - rect.top),
                w: Math.abs(e.clientX - rect.left - dragRef.current.x),
                h: Math.abs(e.clientY - rect.top - dragRef.current.y),
              });
            }}
            onPointerUp={(e) => {
              addMarkFromDrag(e);
              dragRef.current = null;
              setDraft(null);
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={page.img} alt={`Page ${pageIndex + 1}`} className="block w-full" draggable={false} />
            {pageMarks.map((m, j) => (
              <span
                key={j}
                className="absolute"
                style={{
                  left: `${(m.x / page.wPt) * 100}%`,
                  top: `${((page.hPt - m.y - m.height) / page.hPt) * 100}%`,
                  width: `${(m.width / page.wPt) * 100}%`,
                  height: `${(m.height / page.hPt) * 100}%`,
                  backgroundColor: m.type === "highlight" ? "rgba(250, 204, 21, 0.5)" : "transparent",
                  borderBottom: m.type === "underline" ? "3px solid #dc2626" : undefined,
                  border: m.type === "rect" ? "3px solid #2563eb" : undefined,
                  color: "#dc2626",
                  fontWeight: 700,
                  fontSize: 14,
                }}
              >
                {m.type === "text" ? m.text : ""}
              </span>
            ))}
            {draft && (
              <span className="absolute border-2 border-dashed border-[#ea580c] bg-yellow-200/40" style={{ left: draft.x, top: draft.y, width: draft.w, height: draft.h }} />
            )}
          </div>
          <div className="mt-5">
            <Button type="button" variant="accent" onClick={() => void save()} disabled={busy || marks.length === 0}>
              {busy && <Loader2 className="animate-spin" size={20} aria-hidden="true" />}
              {busy ? "Saving…" : `Save annotated PDF (${marks.length} ${marks.length === 1 ? "mark" : "marks"})`}
            </Button>
          </div>
        </>
      )}
      <ErrorBox error={error} />
    </Shell>
  );
}

// ---------------- PDF Viewer ----------------

export function PdfViewerTool() {
  const [files, setFiles] = useState<File[]>([]);
  const [pageCount, setPageCount] = useState(0);
  const [current, setCurrent] = useState(1);
  const [zoom, setZoom] = useState("1.5");
  const [error, setError] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  useDroppedPdf((f) => setFiles([f]));

  useEffect(() => {
    const file = files[0];
    if (!file) return;
    let alive = true;
    (async () => {
      const bytes = await fileToBytes(file);
      const pdfjs = await loadPdfjs();
      const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
      if (alive) {
        setPageCount(doc.numPages);
        setCurrent(1);
      }
    })().catch((err: unknown) => {
      if (alive) setError(err instanceof Error ? err.message : "Could not open this PDF.");
    });
    return () => {
      alive = false;
    };
  }, [files]);

  const renderPage = useCallback(async () => {
    const file = files[0];
    const canvas = canvasRef.current;
    if (!file || !canvas || pageCount === 0) return;
    try {
      const bytes = await fileToBytes(file);
      const pdfjs = await loadPdfjs();
      const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
      const page = await doc.getPage(current);
      const viewport = page.getViewport({ scale: Number(zoom) });
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, viewport }).promise;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not render this page.");
    }
  }, [files, current, zoom, pageCount]);

  useEffect(() => {
    const t = window.setTimeout(() => void renderPage(), 0);
    return () => window.clearTimeout(t);
  }, [renderPage]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!files[0] || pageCount === 0) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") {
        e.preventDefault();
        setCurrent((c) => Math.min(pageCount, c + 1));
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        setCurrent((c) => Math.max(1, c - 1));
      } else if (e.key === "Home") {
        e.preventDefault();
        setCurrent(1);
      } else if (e.key === "End") {
        e.preventDefault();
        setCurrent(pageCount);
      } else if (e.key.toLowerCase() === "f") {
        void containerRef.current?.requestFullscreen?.().catch(() => undefined);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [files, pageCount]);

  const fullscreen = () => {
    void containerRef.current?.requestFullscreen?.().catch(() => setError("Fullscreen was blocked by the browser."));
  };

  return (
    <div className="rounded-2xl border-2 border-[#99f6e4] bg-white p-5 dark:border-teal-900 dark:bg-slate-900">
      <UploadZone files={files} onFilesChange={(f) => { setFiles(f); setError(""); if (f.length === 0) setPageCount(0); }} accept=".pdf,application/pdf" allowedKinds={PDF_KINDS} maxBytes={25 * 1024 * 1024} maxFiles={1} multiple={false} label="Choose a PDF to read" hint="One PDF, up to 25 MB. Drop, paste (Ctrl+V), or browse." />
      <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Read in your browser — your file never leaves this device. Arrow keys turn pages; F opens fullscreen.</p>
      {files[0] && pageCount > 0 && (
        <div ref={containerRef} className="mt-5 bg-slate-100 p-3 dark:bg-slate-950">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" onClick={() => setCurrent((c) => Math.max(1, c - 1))} disabled={current <= 1} aria-label="Previous page">
              <ChevronLeft size={18} aria-hidden="true" /> Prev
            </Button>
            <span className="font-mono text-sm font-bold" aria-live="polite">Page {current} of {pageCount}</span>
            <Button type="button" onClick={() => setCurrent((c) => Math.min(pageCount, c + 1))} disabled={current >= pageCount} aria-label="Next page">
              Next <ChevronRight size={18} aria-hidden="true" />
            </Button>
            <label htmlFor="viewer-zoom" className="sr-only">Zoom</label>
            <select id="viewer-zoom" value={zoom} onChange={(e) => setZoom(e.target.value)} className={`${SELECT_CLASS} w-auto`}>
              <option value="0.75">75%</option>
              <option value="1">100%</option>
              <option value="1.5">150%</option>
              <option value="2">200%</option>
            </select>
            <Button type="button" onClick={fullscreen}>
              <Maximize size={18} aria-hidden="true" /> Fullscreen
            </Button>
            <Button type="button" onClick={() => downloadBlob(files[0], files[0].name)}>
              <Download size={18} aria-hidden="true" /> Download original
            </Button>
          </div>
          <div className="mt-3 overflow-auto rounded-lg border border-[#99f6e4] bg-white p-2 text-center dark:border-teal-800">
            <canvas ref={canvasRef} className="mx-auto max-w-full" aria-label={`Page ${current} of ${pageCount}`} />
          </div>
        </div>
      )}
      <ErrorBox error={error} />
    </div>
  );
}
