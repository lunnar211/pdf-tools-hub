// Thin wrappers for the new single-file tools, all on the shared
// SimplePdfTool shell (same upload zone, quota, progress, error and
// download UX as the existing browser tools).
"use client";
import { useState } from "react";
import { SimplePdfTool } from "./simple-pdf-tool";
import { fileToBytes, renderPdfPagesToImages, flattenPdf, grayscalePdf, type GrayscaleMode } from "@/lib/pdf-client";
import {
  parsePageSpec, extractPages, deletePages, stampPdf, changePageGeometry,
  nUpPdf, bookletPdf, repairPdf, PAGE_SIZES, type StampOptions,
} from "@/lib/pdf-tools-core";
import { formatBytes } from "@/lib/file-detect";

const SELECT_CLASS =
  "min-h-[44px] w-full rounded-lg border-2 border-[#99f6e4] bg-white px-3 py-2 text-slate-900 dark:border-teal-800 dark:bg-slate-800 dark:text-white";
const INPUT_CLASS = SELECT_CLASS;
const LABEL_CLASS = "block font-bold text-slate-900 dark:text-white";

/** Shared "type the pages" field used by Extract and Delete pages. */
function PageSpecField({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <div>
      <label htmlFor="page-spec" className={LABEL_CLASS}>{label}</label>
      <input
        id="page-spec"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Example: 1-3,5"
        inputMode="text"
        autoComplete="off"
        className={`mt-1 ${INPUT_CLASS}`}
      />
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Numbers, dashes for a span, commas between ranges. Example: 1-3,5</p>
    </div>
  );
}

export function ExtractPagesTool() {
  const [spec, setSpec] = useState("");
  return (
    <SimplePdfTool
      tool="extract-pages"
      resultLabel="Your extracted PDF"
      convertLabel="Extract pages"
      optionsNode={<PageSpecField value={spec} onChange={setSpec} label="Pages to keep" />}
      onConvert={async (file) => {
        const bytes = await fileToBytes(file);
        const { PDFDocument } = await import("pdf-lib");
        const total = (await PDFDocument.load(bytes)).getPageCount();
        const indices = parsePageSpec(spec, total);
        const out = await extractPages(bytes, indices);
        const base = file.name.replace(/\.pdf$/i, "");
        return { blob: new Blob([out as unknown as BlobPart], { type: "application/pdf" }), filename: `${base}-extracted.pdf` };
      }}
    />
  );
}

export function DeletePagesTool() {
  const [spec, setSpec] = useState("");
  return (
    <SimplePdfTool
      tool="delete-pages"
      resultLabel="Your PDF without the deleted pages"
      convertLabel="Delete pages"
      optionsNode={<PageSpecField value={spec} onChange={setSpec} label="Pages to delete" />}
      onConvert={async (file) => {
        const bytes = await fileToBytes(file);
        const { PDFDocument } = await import("pdf-lib");
        const total = (await PDFDocument.load(bytes)).getPageCount();
        const indices = parsePageSpec(spec, total);
        const out = await deletePages(bytes, indices);
        const base = file.name.replace(/\.pdf$/i, "");
        return { blob: new Blob([out as unknown as BlobPart], { type: "application/pdf" }), filename: `${base}-pages-deleted.pdf` };
      }}
    />
  );
}

export function StampPdfTool() {
  const [kind, setKind] = useState<StampOptions["kind"]>("text");
  const [text, setText] = useState("DRAFT");
  const [prefix, setPrefix] = useState("DOC-");
  const [startAt, setStartAt] = useState("1");
  const [position, setPosition] = useState<StampOptions["position"]>("bottom-center");
  const [dateFormat, setDateFormat] = useState<"iso" | "uk" | "us">("iso");
  const [size, setSize] = useState("10");
  return (
    <SimplePdfTool
      tool="stamp-pdf"
      resultLabel="Your stamped PDF"
      convertLabel="Stamp PDF"
      optionsNode={
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="stamp-kind" className={LABEL_CLASS}>Stamp type</label>
            <select id="stamp-kind" value={kind} onChange={(e) => setKind(e.target.value as StampOptions["kind"])} className={`mt-1 ${SELECT_CLASS}`}>
              <option value="text">Custom text (header / footer)</option>
              <option value="date">Today&apos;s date</option>
              <option value="page">Page numbers (Page X of Y)</option>
              <option value="bates">Bates numbers (DOC-0001…)</option>
            </select>
          </div>
          <div>
            <label htmlFor="stamp-position" className={LABEL_CLASS}>Position</label>
            <select id="stamp-position" value={position} onChange={(e) => setPosition(e.target.value as StampOptions["position"])} className={`mt-1 ${SELECT_CLASS}`}>
              <option value="top-left">Top left</option>
              <option value="top-center">Top centre</option>
              <option value="top-right">Top right</option>
              <option value="bottom-left">Bottom left</option>
              <option value="bottom-center">Bottom centre</option>
              <option value="bottom-right">Bottom right</option>
            </select>
          </div>
          {kind === "text" && (
            <div>
              <label htmlFor="stamp-text" className={LABEL_CLASS}>Stamp text</label>
              <input id="stamp-text" value={text} onChange={(e) => setText(e.target.value)} className={`mt-1 ${INPUT_CLASS}`} />
            </div>
          )}
          {kind === "date" && (
            <div>
              <label htmlFor="stamp-date-format" className={LABEL_CLASS}>Date format</label>
              <select id="stamp-date-format" value={dateFormat} onChange={(e) => setDateFormat(e.target.value as "iso" | "uk" | "us")} className={`mt-1 ${SELECT_CLASS}`}>
                <option value="iso">2026-12-04 (year-month-day)</option>
                <option value="uk">04/12/2026 (day/month/year)</option>
                <option value="us">12/04/2026 (month/day/year)</option>
              </select>
            </div>
          )}
          {kind === "bates" && (
            <>
              <div>
                <label htmlFor="stamp-prefix" className={LABEL_CLASS}>Bates prefix</label>
                <input id="stamp-prefix" value={prefix} onChange={(e) => setPrefix(e.target.value)} className={`mt-1 ${INPUT_CLASS}`} />
              </div>
              <div>
                <label htmlFor="stamp-start" className={LABEL_CLASS}>Start number</label>
                <input id="stamp-start" value={startAt} onChange={(e) => setStartAt(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" className={`mt-1 ${INPUT_CLASS}`} />
              </div>
            </>
          )}
          <div>
            <label htmlFor="stamp-size" className={LABEL_CLASS}>Text size</label>
            <select id="stamp-size" value={size} onChange={(e) => setSize(e.target.value)} className={`mt-1 ${SELECT_CLASS}`}>
              <option value="9">Small (9 pt)</option>
              <option value="10">Normal (10 pt)</option>
              <option value="12">Large (12 pt)</option>
              <option value="14">Very large (14 pt)</option>
            </select>
          </div>
        </div>
      }
      onConvert={async (file) => {
        const bytes = await fileToBytes(file);
        const out = await stampPdf(bytes, {
          kind, text, prefix, startAt: Number(startAt) || 1, digits: 4,
          position, size: Number(size), dateFormat,
        });
        const base = file.name.replace(/\.pdf$/i, "");
        return { blob: new Blob([out as unknown as BlobPart], { type: "application/pdf" }), filename: `${base}-stamped.pdf` };
      }}
    />
  );
}

export function PageSizeTool() {
  const [mode, setMode] = useState<"resize" | "crop" | "margins">("resize");
  const [sizeKey, setSizeKey] = useState("a4");
  const [orientation, setOrientation] = useState<"portrait" | "landscape">("portrait");
  const [crop, setCrop] = useState({ top: "36", right: "36", bottom: "36", left: "36" });
  const [margin, setMargin] = useState("36");
  return (
    <SimplePdfTool
      tool="page-size"
      resultLabel="Your resized PDF"
      convertLabel="Apply"
      optionsNode={
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="geo-mode" className={LABEL_CLASS}>Change</label>
            <select id="geo-mode" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} className={`mt-1 ${SELECT_CLASS}`}>
              <option value="resize">Resize pages to a standard size</option>
              <option value="crop">Crop pages (trim the edges)</option>
              <option value="margins">Add white margins</option>
            </select>
          </div>
          {mode === "resize" && (
            <>
              <div>
                <label htmlFor="geo-size" className={LABEL_CLASS}>New page size</label>
                <select id="geo-size" value={sizeKey} onChange={(e) => setSizeKey(e.target.value)} className={`mt-1 ${SELECT_CLASS}`}>
                  {Object.entries(PAGE_SIZES).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="geo-orient" className={LABEL_CLASS}>Orientation</label>
                <select id="geo-orient" value={orientation} onChange={(e) => setOrientation(e.target.value as typeof orientation)} className={`mt-1 ${SELECT_CLASS}`}>
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </div>
            </>
          )}
          {mode === "crop" && (
            <div className="sm:col-span-2">
              <p className={LABEL_CLASS}>Crop amount on each edge (points; 72 points = 1 inch)</p>
              <div className="mt-1 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(["top", "right", "bottom", "left"] as const).map((edge) => (
                  <label key={edge} className="block text-sm font-semibold capitalize">
                    {edge}
                    <input value={crop[edge]} onChange={(e) => setCrop({ ...crop, [edge]: e.target.value.replace(/[^0-9]/g, "") })} inputMode="numeric" className={`mt-1 ${INPUT_CLASS}`} aria-label={`Crop ${edge}`} />
                  </label>
                ))}
              </div>
            </div>
          )}
          {mode === "margins" && (
            <div>
              <label htmlFor="geo-margin" className={LABEL_CLASS}>Margin on each side (points; 36 = half an inch)</label>
              <input id="geo-margin" value={margin} onChange={(e) => setMargin(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" className={`mt-1 ${INPUT_CLASS}`} />
            </div>
          )}
        </div>
      }
      onConvert={async (file) => {
        const bytes = await fileToBytes(file);
        const out = await changePageGeometry(bytes, {
          mode, sizeKey, orientation,
          crop: { top: Number(crop.top) || 0, right: Number(crop.right) || 0, bottom: Number(crop.bottom) || 0, left: Number(crop.left) || 0 },
          margin: Number(margin) || 0,
        });
        const base = file.name.replace(/\.pdf$/i, "");
        return { blob: new Blob([out as unknown as BlobPart], { type: "application/pdf" }), filename: `${base}-resized.pdf` };
      }}
    />
  );
}

export function NUpTool() {
  const [mode, setMode] = useState<"nup" | "booklet">("nup");
  const [perSheet, setPerSheet] = useState("4");
  return (
    <SimplePdfTool
      tool="n-up-pdf"
      resultLabel="Your N-up / booklet PDF"
      convertLabel={mode === "booklet" ? "Create booklet" : "Create N-up PDF"}
      optionsNode={
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="nup-mode" className={LABEL_CLASS}>Layout</label>
            <select id="nup-mode" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} className={`mt-1 ${SELECT_CLASS}`}>
              <option value="nup">N-up — several pages per sheet</option>
              <option value="booklet">Booklet — foldable printer&apos;s spreads</option>
            </select>
          </div>
          {mode === "nup" && (
            <div>
              <label htmlFor="nup-count" className={LABEL_CLASS}>Pages per sheet</label>
              <select id="nup-count" value={perSheet} onChange={(e) => setPerSheet(e.target.value)} className={`mt-1 ${SELECT_CLASS}`}>
                <option value="2">2 per sheet</option>
                <option value="4">4 per sheet</option>
                <option value="6">6 per sheet</option>
                <option value="9">9 per sheet</option>
                <option value="16">16 per sheet</option>
              </select>
            </div>
          )}
          {mode === "booklet" && (
            <p className="text-sm text-slate-600 dark:text-slate-300">Print double-sided, flip on the short edge, then fold the stack — the pages read in order.</p>
          )}
        </div>
      }
      onConvert={async (file) => {
        const bytes = await fileToBytes(file);
        const out = mode === "booklet" ? await bookletPdf(bytes) : await nUpPdf(bytes, Number(perSheet));
        const base = file.name.replace(/\.pdf$/i, "");
        return { blob: new Blob([out as unknown as BlobPart], { type: "application/pdf" }), filename: mode === "booklet" ? `${base}-booklet.pdf` : `${base}-${perSheet}up.pdf` };
      }}
    />
  );
}

export function PdfToPngTool() {
  const [format, setFormat] = useState<"png" | "webp">("png");
  const [dpi, setDpi] = useState("150");
  return (
    <SimplePdfTool
      tool="pdf-to-png"
      resultLabel="Your PNG / WebP images"
      convertLabel={`Convert to ${format.toUpperCase()}`}
      optionsNode={
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="png-format" className={LABEL_CLASS}>Image format</label>
            <select id="png-format" value={format} onChange={(e) => setFormat(e.target.value as typeof format)} className={`mt-1 ${SELECT_CLASS}`}>
              <option value="png">PNG — lossless, best for text</option>
              <option value="webp">WebP — much smaller, best for the web</option>
            </select>
          </div>
          <div>
            <label htmlFor="png-dpi" className={LABEL_CLASS}>Image detail (DPI)</label>
            <select id="png-dpi" value={dpi} onChange={(e) => setDpi(e.target.value)} className={`mt-1 ${SELECT_CLASS}`}>
              <option value="72">72 DPI (screen size)</option>
              <option value="150">150 DPI (good for screens and sharing)</option>
              <option value="300">300 DPI (print quality, large files)</option>
            </select>
          </div>
        </div>
      }
      onConvert={async (file, onProgress) => {
        const bytes = await fileToBytes(file);
        const scale = Number(dpi) / 72;
        const pages = await renderPdfPagesToImages(bytes, scale, format, 0.92, (done, total) => {
          onProgress(`Rendering page ${done} of ${total}…`);
        });
        const base = file.name.replace(/\.pdf$/i, "");
        const ext = format;
        if (pages.length === 1) {
          return { blob: pages[0], filename: `${base}.${ext}` };
        }
        const JSZip = (await import("jszip")).default;
        const zip = new JSZip();
        pages.forEach((blob, i) => zip.file(`${base}-page-${i + 1}.${ext}`, blob));
        return { blob: await zip.generateAsync({ type: "blob" }), filename: `${base}-pages.zip` };
      }}
    />
  );
}

export function RepairPdfTool() {
  return (
    <SimplePdfTool
      tool="repair-pdf"
      resultLabel="Your repaired PDF"
      convertLabel="Repair PDF"
      onConvert={async (file, onProgress) => {
        const bytes = await fileToBytes(file);
        onProgress("Reading the damaged file…");
        const { bytes: out, pages } = await repairPdf(bytes);
        const base = file.name.replace(/\.pdf$/i, "");
        return {
          blob: new Blob([out as unknown as BlobPart], { type: "application/pdf" }),
          filename: `${base}-repaired.pdf`,
          resultNote: `Repaired: ${pages} ${pages === 1 ? "page" : "pages"} recovered — was ${formatBytes(file.size)}, now ${formatBytes(out.length)}. Try opening it now; if a reader still refuses it, the pages themselves were too damaged to rebuild.`,
        };
      }}
    />
  );
}

export function FlattenPdfTool() {
  const [dpi, setDpi] = useState("150");
  return (
    <SimplePdfTool
      tool="flatten-pdf"
      resultLabel="Your flattened PDF"
      convertLabel="Flatten PDF"
      optionsNode={
        <div>
          <label htmlFor="flatten-dpi" className={LABEL_CLASS}>Image detail (DPI)</label>
          <select id="flatten-dpi" value={dpi} onChange={(e) => setDpi(e.target.value)} className={`mt-1 ${SELECT_CLASS}`}>
            <option value="72">72 DPI (screen size, smallest file)</option>
            <option value="150">150 DPI (good for screens and sharing)</option>
            <option value="300">300 DPI (print quality, large file)</option>
          </select>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Every page becomes a picture — forms, annotations and selectable text are gone. The file usually grows; 150 DPI is the everyday choice.</p>
        </div>
      }
      onConvert={async (file, onProgress) => {
        const bytes = await fileToBytes(file);
        const scale = Number(dpi) / 72;
        const { bytes: out, pages } = await flattenPdf(bytes, scale, (done, total) => {
          onProgress(`Flattening page ${done} of ${total}…`);
        });
        const base = file.name.replace(/\.pdf$/i, "");
        return {
          blob: new Blob([out as unknown as BlobPart], { type: "application/pdf" }),
          filename: `${base}-flattened.pdf`,
          resultNote: `Flattened ${pages} ${pages === 1 ? "page" : "pages"} at ${dpi} DPI — each page is now a picture, so text is visible but not selectable or searchable.`,
        };
      }}
    />
  );
}

export function GrayscalePdfTool() {
  const [mode, setMode] = useState<GrayscaleMode>("grey");
  const [dpi, setDpi] = useState("150");
  return (
    <SimplePdfTool
      tool="grayscale-pdf"
      resultLabel="Your black-and-white PDF"
      convertLabel="Make it black-and-white"
      optionsNode={
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="grayscale-mode" className={LABEL_CLASS}>Colour removal</label>
            <select id="grayscale-mode" value={mode} onChange={(e) => setMode(e.target.value as GrayscaleMode)} className={`mt-1 ${SELECT_CLASS}`}>
              <option value="grey">Grey shades — photos still look like photos</option>
              <option value="bw">Pure black-and-white — cheapest printing</option>
            </select>
          </div>
          <div>
            <label htmlFor="grayscale-dpi" className={LABEL_CLASS}>Image detail (DPI)</label>
            <select id="grayscale-dpi" value={dpi} onChange={(e) => setDpi(e.target.value)} className={`mt-1 ${SELECT_CLASS}`}>
              <option value="72">72 DPI (screen size, smallest file)</option>
              <option value="150">150 DPI (good for screens and sharing)</option>
              <option value="300">300 DPI (print quality, large file)</option>
            </select>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300 sm:col-span-2">
            Every page is redrawn without colour, so text becomes a picture and is no longer selectable or searchable. Keep your colour original.
          </p>
        </div>
      }
      onConvert={async (file, onProgress) => {
        const bytes = await fileToBytes(file);
        const scale = Number(dpi) / 72;
        const { bytes: out, pages } = await grayscalePdf(bytes, scale, mode, (done, total) => {
          onProgress(`Removing colour from page ${done} of ${total}…`);
        });
        const base = file.name.replace(/\.pdf$/i, "");
        return {
          blob: new Blob([out as unknown as BlobPart], { type: "application/pdf" }),
          filename: `${base}-grayscale.pdf`,
          resultNote: `Converted ${pages} ${pages === 1 ? "page" : "pages"} to ${mode === "bw" ? "pure black-and-white" : "grey shades"} at ${dpi} DPI — was ${formatBytes(file.size)}, now ${formatBytes(out.length)}. Text is now a picture, not selectable.`,
        };
      }}
    />
  );
}
