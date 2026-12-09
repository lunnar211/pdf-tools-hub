// Pure PDF operations for the browser tools (pdf-lib only, no DOM), so
// they are unit-testable in Node and run entirely on the user's device.
// Every function takes/returns raw PDF bytes; the UI layer owns files,
// progress, quota and downloads. Nothing here uploads anything.
import {
  PDFDocument,
  PDFName,
  StandardFonts,
  rgb,
  type PDFPage,
} from "pdf-lib";

export const PAGE_SIZES: Record<string, { w: number; h: number; label: string }> = {
  a4: { w: 595.28, h: 841.89, label: "A4 (210 × 297 mm)" },
  letter: { w: 612, h: 792, label: "Letter (8.5 × 11 in)" },
  legal: { w: 612, h: 1008, label: "Legal (8.5 × 14 in)" },
  a3: { w: 841.89, h: 1190.55, label: "A3 (297 × 420 mm)" },
  a5: { w: 419.53, h: 595.28, label: "A5 (148 × 210 mm)" },
};

async function load(bytes: Uint8Array): Promise<PDFDocument> {
  return PDFDocument.load(bytes, { ignoreEncryption: true });
}

/** Parse a page spec like "1-3,5,8" (1-based) into 0-based indices.
 *  Throws a plain-English error for anything invalid. */
export function parsePageSpec(spec: string, total: number): number[] {
  const out: number[] = [];
  const parts = spec.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) throw new Error("Type at least one page, for example 1-3,5.");
  for (const part of parts) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part);
    if (!m) throw new Error(`"${part}" is not a valid page or range. Use numbers like 1-3,5.`);
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    if (a < 1 || b > total || a > b) {
      throw new Error(`Pages must be between 1 and ${total}. "${part}" is out of range.`);
    }
    for (let p = a; p <= b; p++) out.push(p - 1);
  }
  const dupes = new Set(out);
  if (dupes.size !== out.length) throw new Error("Each page can only appear once — remove the duplicate.");
  return out;
}

/** Copy the given 0-based page indices into a new PDF, in order. */
export async function extractPages(bytes: Uint8Array, indices: number[]): Promise<Uint8Array> {
  if (indices.length === 0) throw new Error("Choose at least one page to keep.");
  const src = await load(bytes);
  const out = await PDFDocument.create();
  const pages = await out.copyPages(src, indices);
  pages.forEach((p) => out.addPage(p));
  return out.save({ useObjectStreams: true });
}

/** Keep every page except the given 0-based indices. */
export async function deletePages(bytes: Uint8Array, indices: number[]): Promise<Uint8Array> {
  const src = await load(bytes);
  const total = src.getPageCount();
  const drop = new Set(indices);
  const keep = Array.from({ length: total }, (_, i) => i).filter((i) => !drop.has(i));
  if (keep.length === 0) throw new Error("Deleting every page would leave an empty PDF — keep at least one page.");
  return extractPages(bytes, keep);
}

/** Keep only odd (1,3,5…) or even (2,4,6…) pages, 1-based counting. */
export async function oddEvenPages(bytes: Uint8Array, mode: "odd" | "even"): Promise<Uint8Array> {
  const src = await load(bytes);
  const keep: number[] = [];
  for (let i = 0; i < src.getPageCount(); i++) {
    const isOdd = (i + 1) % 2 === 1;
    if ((mode === "odd" && isOdd) || (mode === "even" && !isOdd)) keep.push(i);
  }
  if (keep.length === 0) throw new Error(`This PDF has no ${mode} pages to keep.`);
  return extractPages(bytes, keep);
}

/** Interleave two PDFs page by page (front & back scans): A1, B1, A2, B2…
 *  The longer file's leftover pages go at the end. */
export async function interleavePdfs(a: Uint8Array, b: Uint8Array): Promise<Uint8Array> {
  const docA = await load(a);
  const docB = await load(b);
  const out = await PDFDocument.create();
  const n = Math.max(docA.getPageCount(), docB.getPageCount());
  for (let i = 0; i < n; i++) {
    if (i < docA.getPageCount()) {
      const [p] = await out.copyPages(docA, [i]);
      out.addPage(p);
    }
    if (i < docB.getPageCount()) {
      const [p] = await out.copyPages(docB, [i]);
      out.addPage(p);
    }
  }
  return out.save({ useObjectStreams: true });
}

export type PdfMetadata = {
  title: string; author: string; subject: string; keywords: string;
  creator: string; producer: string;
};

export async function getMetadata(bytes: Uint8Array): Promise<PdfMetadata> {
  const doc = await load(bytes);
  return {
    title: doc.getTitle() ?? "",
    author: doc.getAuthor() ?? "",
    subject: doc.getSubject() ?? "",
    keywords: doc.getKeywords() ?? "",
    creator: doc.getCreator() ?? "",
    producer: doc.getProducer() ?? "",
  };
}

/** Set metadata fields (empty string clears that field). Also strips the
 *  embedded XMP metadata packet when `stripXmp` is set, so "remove
 *  metadata" really removes the hidden copy too. */
export async function setMetadata(
  bytes: Uint8Array,
  meta: Partial<PdfMetadata>,
  stripXmp = false,
): Promise<Uint8Array> {
  const doc = await load(bytes);
  if (meta.title !== undefined) doc.setTitle(meta.title);
  if (meta.author !== undefined) doc.setAuthor(meta.author);
  if (meta.subject !== undefined) doc.setSubject(meta.subject);
  if (meta.keywords !== undefined) doc.setKeywords(meta.keywords.split(/[,\n]/).map((s) => s.trim()).filter(Boolean));
  if (meta.creator !== undefined) doc.setCreator(meta.creator);
  if (meta.producer !== undefined) doc.setProducer(meta.producer);
  if (stripXmp) {
    try {
      const catalog = doc.catalog;
      const dict = catalog as unknown as { delete?: (k: unknown) => boolean; lookup?: (k: unknown) => unknown };
      if (typeof dict.delete === "function") dict.delete(PDFName.of("Metadata"));
    } catch {
      /* XMP removal is best-effort; the visible fields are already cleared. */
    }
  }
  return doc.save({ useObjectStreams: true });
}

export type StampOptions = {
  kind: "text" | "date" | "page" | "bates";
  text: string;
  /** Bates prefix, e.g. "DOC-". */
  prefix?: string;
  startAt?: number;
  digits?: number;
  position: "top-left" | "top-center" | "top-right" | "bottom-left" | "bottom-center" | "bottom-right";
  size?: number;
  color?: string; // #rrggbb
  opacity?: number;
  /** Date format for kind=date: "iso" | "uk" | "us". */
  dateFormat?: "iso" | "uk" | "us";
};

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex || "#666666").trim());
  if (!m) return { r: 0.4, g: 0.4, b: 0.4 };
  const v = parseInt(m[1], 16);
  return { r: ((v >> 16) & 255) / 255, g: ((v >> 8) & 255) / 255, b: (v & 255) / 255 };
}

export function formatStampDate(d: Date, format: "iso" | "uk" | "us"): string {
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  if (format === "uk") return `${dd}/${mm}/${yyyy}`;
  if (format === "us") return `${mm}/${dd}/${yyyy}`;
  return `${yyyy}-${mm}-${dd}`;
}

export function stampTextForPage(opts: StampOptions, pageIndex: number, total: number, now = new Date()): string {
  switch (opts.kind) {
    case "date":
      return formatStampDate(now, opts.dateFormat ?? "iso");
    case "page":
      return `Page ${pageIndex + 1} of ${total}`;
    case "bates": {
      const n = (opts.startAt ?? 1) + pageIndex;
      return `${opts.prefix ?? ""}${String(n).padStart(opts.digits ?? 4, "0")}`;
    }
    default:
      return opts.text;
  }
}

/** Draw a text / date / page-number / Bates stamp on every page. */
export async function stampPdf(bytes: Uint8Array, opts: StampOptions, now = new Date()): Promise<Uint8Array> {
  const doc = await load(bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const size = opts.size ?? 10;
  const { r, g, b } = hexToRgb(opts.color ?? "#666666");
  const pages = doc.getPages();
  pages.forEach((page, i) => {
    const text = stampTextForPage(opts, i, pages.length, now);
    if (!text) return;
    const { width, height } = page.getSize();
    const w = font.widthOfTextAtSize(text, size);
    const margin = 36;
    const top = opts.position.startsWith("top");
    const y = top ? height - margin : margin;
    let x = margin;
    if (opts.position.endsWith("center")) x = width / 2 - w / 2;
    if (opts.position.endsWith("right")) x = width - margin - w;
    page.drawText(text, { x, y, size, font, color: rgb(r, g, b), opacity: opts.opacity ?? 0.8 });
  });
  return doc.save({ useObjectStreams: true });
}

/** Place a signature on one page: either a drawn signature image (PNG
 *  data URL / bytes) or typed text in a script-style font. Coordinates are
 *  PDF points from the bottom-left of the page. */
export async function signPdf(
  bytes: Uint8Array,
  opts: {
    pageIndex: number;
    x: number; y: number; width: number; height: number;
    imageBytes?: Uint8Array;
    typedText?: string;
  },
): Promise<Uint8Array> {
  const doc = await load(bytes);
  const pages = doc.getPages();
  if (opts.pageIndex < 0 || opts.pageIndex >= pages.length) {
    throw new Error(`Page ${opts.pageIndex + 1} does not exist in this PDF.`);
  }
  const page = pages[opts.pageIndex];
  if (opts.imageBytes) {
    const img = await doc.embedPng(opts.imageBytes);
    page.drawImage(img, { x: opts.x, y: opts.y, width: opts.width, height: opts.height });
  } else if (opts.typedText?.trim()) {
    const font = await doc.embedFont(StandardFonts.TimesRomanItalic);
    const size = Math.min(opts.height * 0.7, 28);
    page.drawText(opts.typedText.trim(), { x: opts.x, y: opts.y + opts.height / 4, size, font, color: rgb(0.1, 0.1, 0.4) });
  } else {
    throw new Error("Draw a signature or type your name first.");
  }
  return doc.save({ useObjectStreams: true });
}

export type GeometryOptions = {
  mode: "resize" | "crop" | "margins";
  /** Target size key for resize mode. */
  sizeKey?: string;
  orientation?: "portrait" | "landscape";
  /** Crop insets in points (crop mode). */
  crop?: { top: number; right: number; bottom: number; left: number };
  /** Margin in points added around each page (margins mode). */
  margin?: number;
};

/** Resize pages to a standard size, crop pages, or add white margins —
 *  all by embedding each page into a fresh page, so the content scales
 *  cleanly instead of being cut off. */
export async function changePageGeometry(bytes: Uint8Array, opts: GeometryOptions): Promise<Uint8Array> {
  const src = await load(bytes);
  const out = await PDFDocument.create();
  const embedded = await out.embedPdf(bytes, src.getPageIndices());
  const srcPages = src.getPages();
  for (let i = 0; i < srcPages.length; i++) {
    const srcPage = srcPages[i];
    const { width: sw, height: sh } = srcPage.getSize();
    const embeddedPage = embedded[i];
    if (opts.mode === "crop" && opts.crop) {
      const c = opts.crop;
      const page = out.addPage([sw, sh]);
      // Draw the source page shifted so the crop window lands on the page.
      const scale = 1;
      page.drawPage(embeddedPage, { x: -c.left * scale, y: -c.bottom * scale, width: sw, height: sh });
      // Shrink the visible area to the crop window.
      const cropW = Math.max(10, sw - c.left - c.right);
      const cropH = Math.max(10, sh - c.top - c.bottom);
      page.setCropBox(c.left, c.bottom, cropW, cropH);
      page.setMediaBox(0, 0, sw, sh);
    } else if (opts.mode === "margins") {
      const m = opts.margin ?? 36;
      const page = out.addPage([sw + m * 2, sh + m * 2]);
      page.drawPage(embeddedPage, { x: m, y: m, width: sw, height: sh });
    } else {
      const size = PAGE_SIZES[opts.sizeKey ?? "a4"] ?? PAGE_SIZES.a4;
      let tw = size.w;
      let th = size.h;
      if (opts.orientation === "landscape") [tw, th] = [th, tw];
      const scale = Math.min(tw / sw, th / sh);
      const dw = sw * scale;
      const dh = sh * scale;
      const page = out.addPage([tw, th]);
      page.drawPage(embeddedPage, { x: (tw - dw) / 2, y: (th - dh) / 2, width: dw, height: dh });
    }
  }
  return out.save({ useObjectStreams: true });
}

/** N-up: put `perSheet` source pages on each output page (grid), so a
 *  handout prints several pages per sheet. Output pages keep the source
 *  page size. */
export async function nUpPdf(bytes: Uint8Array, perSheet: number): Promise<Uint8Array> {
  const cols = perSheet === 2 ? 2 : perSheet === 4 ? 2 : perSheet === 6 ? 3 : perSheet === 9 ? 3 : 4;
  const rows = Math.ceil(perSheet / cols);
  const src = await load(bytes);
  const out = await PDFDocument.create();
  const embedded = await out.embedPdf(bytes, src.getPageIndices());
  const { width: pw, height: ph } = src.getPages()[0].getSize();
  const cellW = pw / cols;
  const cellH = ph / rows;
  for (let start = 0; start < src.getPageCount(); start += perSheet) {
    const page = out.addPage([pw, ph]);
    for (let k = 0; k < perSheet && start + k < src.getPageCount(); k++) {
      const col = k % cols;
      const row = Math.floor(k / cols);
      const srcPage = src.getPages()[start + k];
      const { width: sw, height: sh } = srcPage.getSize();
      const scale = Math.min(cellW / sw, cellH / sh) * 0.96;
      const dw = sw * scale;
      const dh = sh * scale;
      const x = col * cellW + (cellW - dw) / 2;
      // Rows run top-to-bottom; PDF y runs bottom-to-top.
      const y = ph - (row + 1) * cellH + (cellH - dh) / 2;
      page.drawPage(embedded[start + k], { x, y, width: dw, height: dh });
    }
  }
  return out.save({ useObjectStreams: true });
}

/** Booklet imposition: reorder pages into printer's spreads (4 pages per
 *  sheet, 2 per side) so the printed sheets fold into a booklet. Pages
 *  are padded with blanks to a multiple of 4. Each output page is one
 *  landscape sheet holding two source pages side by side. */
export async function bookletPdf(bytes: Uint8Array): Promise<Uint8Array> {
  const src = await load(bytes);
  const total = src.getPageCount();
  const padded = Math.ceil(total / 4) * 4;
  const out = await PDFDocument.create();
  const embedded = await out.embedPdf(bytes, src.getPageIndices());
  const { width: pw, height: ph } = src.getPages()[0].getSize();
  const sheetW = pw * 2;
  const sheetH = ph;
  // Sheet s (0-based) prints: front [last-2s, 2s], back [2s+1, last-2s-1]
  // in 0-based page numbers of the padded document.
  for (let s = 0; s < padded / 4; s++) {
    const front: (number | null)[] = [padded - 1 - 2 * s, 2 * s];
    const back: (number | null)[] = [2 * s + 1, padded - 2 - 2 * s];
    for (const pair of [front, back]) {
      const sheet = out.addPage([sheetW, sheetH]);
      pair.forEach((srcIdx, side) => {
        if (srcIdx === null || srcIdx >= total) return; // blank pad page
        sheet.drawPage(embedded[srcIdx], { x: side * pw, y: 0, width: pw, height: ph });
      });
    }
  }
  return out.save({ useObjectStreams: true });
}

export type Annotation = {
  pageIndex: number;
  type: "highlight" | "underline" | "rect" | "text";
  /** PDF points, origin bottom-left. */
  x: number; y: number; width: number; height: number;
  color?: string; // #rrggbb
  opacity?: number;
  text?: string;
};

/** Burn annotations into the PDF (real vector marks, not a separate layer
 *  that can be toggled off). Highlights are translucent rectangles drawn
 *  over the text; underlines are thick lines under it. */
export async function annotatePdf(bytes: Uint8Array, annotations: Annotation[]): Promise<Uint8Array> {
  if (annotations.length === 0) throw new Error("Add at least one annotation first.");
  const doc = await load(bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const a of annotations) {
    const page = doc.getPages()[a.pageIndex];
    if (!page) continue;
    const { r, g, b } = hexToRgb(a.color ?? "#facc15");
    const op = a.opacity ?? (a.type === "highlight" ? 0.4 : 1);
    if (a.type === "highlight" || a.type === "rect") {
      page.drawRectangle({ x: a.x, y: a.y, width: a.width, height: a.height, color: rgb(r, g, b), opacity: op });
    } else if (a.type === "underline") {
      page.drawLine({
        start: { x: a.x, y: a.y },
        end: { x: a.x + a.width, y: a.y },
        thickness: 2, color: rgb(r, g, b), opacity: op,
      });
    } else if (a.type === "text" && a.text) {
      page.drawText(a.text, { x: a.x, y: a.y, size: 12, font, color: rgb(r, g, b) });
    }
  }
  return doc.save({ useObjectStreams: true });
}

// ---- Text → PDF / Markdown → PDF ----

function wrapLine(text: string, font: { widthOfTextAtSize: (t: string, s: number) => number }, size: number, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (font.widthOfTextAtSize(next, size) <= maxWidth || !cur) cur = next;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

type TextBlock = { text: string; size: number; bold: boolean; mono: boolean; gapAfter: number };

export function markdownToBlocks(md: string): TextBlock[] {
  const blocks: TextBlock[] = [];
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  let inCode = false;
  let codeBuf: string[] = [];
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, "");
    if (line.trim().startsWith("```")) {
      if (inCode) {
        blocks.push({ text: codeBuf.join("\n"), size: 11, bold: false, mono: true, gapAfter: 10 });
        codeBuf = [];
        inCode = false;
      } else inCode = true;
      continue;
    }
    if (inCode) {
      codeBuf.push(line);
      continue;
    }
    if (!line.trim()) continue;
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) {
      blocks.push({ text: h[2].replace(/\*\*/g, ""), size: h[1].length === 1 ? 22 : h[1].length === 2 ? 17 : 14, bold: true, mono: false, gapAfter: 8 });
      continue;
    }
    const bullet = /^[-*]\s+(.*)$/.exec(line);
    if (bullet) {
      blocks.push({ text: `•  ${bullet[1].replace(/\*\*/g, "")}`, size: 12, bold: false, mono: false, gapAfter: 3 });
      continue;
    }
    const numbered = /^\d+\.\s+(.*)$/.exec(line);
    if (numbered) {
      blocks.push({ text: line.replace(/\*\*/g, ""), size: 12, bold: false, mono: false, gapAfter: 3 });
      continue;
    }
    const bold = line.includes("**");
    blocks.push({ text: line.replace(/\*\*/g, ""), size: 12, bold, mono: false, gapAfter: 6 });
  }
  if (inCode && codeBuf.length) blocks.push({ text: codeBuf.join("\n"), size: 11, bold: false, mono: true, gapAfter: 10 });
  return blocks;
}

export async function textToPdf(
  input: string,
  opts: { title?: string; markdown?: boolean; fontSize?: number } = {},
): Promise<Uint8Array> {
  const text = input.replace(/\r\n/g, "\n");
  if (!text.trim()) throw new Error("Type or paste some text first.");
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const mono = await doc.embedFont(StandardFonts.Courier);
  if (opts.title) doc.setTitle(opts.title);
  const W = 595.28;
  const H = 841.89;
  const margin = 56;
  const maxWidth = W - margin * 2;
  const blocks: TextBlock[] = opts.markdown
    ? markdownToBlocks(text)
    : text.split("\n").map((t) => ({ text: t, size: opts.fontSize ?? 12, bold: false, mono: false, gapAfter: 2 }));
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - margin;
  const newPage = () => {
    page = doc.addPage([W, H]);
    y = H - margin;
  };
  for (const block of blocks) {
    const font = block.mono ? mono : block.bold ? bold : regular;
    const size = block.size;
    const lineHeight = size * 1.45;
    const rawLines = block.mono ? block.text.split("\n") : block.text.split("\n").flatMap((l) => wrapLine(l, font, size, maxWidth));
    for (const line of rawLines) {
      if (y - lineHeight < margin) newPage();
      page.drawText(line, { x: margin, y: y - size, size, font, color: rgb(0.12, 0.12, 0.12) });
      y -= lineHeight;
    }
    y -= block.gapAfter;
    if (y < margin + 20) newPage();
  }
  return doc.save({ useObjectStreams: true });
}

// ---- Inspector (honest, byte-level facts only) ----

export type PdfInfo = {
  pageCount: number;
  version: string;
  fileSize: number;
  pages: { width: number; height: number; orientation: "portrait" | "landscape" | "square" }[];
  fonts: string[];
  metadata: PdfMetadata;
  hasXmp: boolean;
};

export async function inspectPdf(bytes: Uint8Array): Promise<PdfInfo> {
  const doc = await load(bytes);
  const header = new TextDecoder("latin1").decode(bytes.subarray(0, 20));
  const version = /%PDF-([\d.]+)/.exec(header)?.[1] ?? "unknown";
  const pages = doc.getPages().map((p) => {
    const { width, height } = p.getSize();
    return {
      width: Math.round(width * 100) / 100,
      height: Math.round(height * 100) / 100,
      orientation: (width > height ? "landscape" : width < height ? "portrait" : "square") as PdfInfo["pages"][number]["orientation"],
    };
  });
  // Font names: read the raw /BaseFont entries. This lists the fonts the
  // file declares — it is not a render check, and the UI says so.
  const raw = new TextDecoder("latin1").decode(bytes);
  const fonts = [...new Set([...raw.matchAll(/\/BaseFont\s*\/([^\s\/\[\]<>()]+)/g)].map((m) => m[1].replace(/#([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))) )];
  const metadata = await getMetadata(bytes);
  return {
    pageCount: doc.getPageCount(),
    version,
    fileSize: bytes.length,
    pages,
    fonts,
    metadata,
    hasXmp: raw.includes("/Metadata"),
  };
}

/** Count words/characters of extracted text (shared by PDF-to-Text UI). */
export function countWords(text: string): { words: number; chars: number; charsNoSpaces: number; lines: number } {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return {
    words,
    chars: text.length,
    charsNoSpaces: text.replace(/\s/g, "").length,
    lines: text ? text.split("\n").length : 0,
  };
}

// ---- Repair (rebuild a damaged PDF) ----

export type RepairReport = {
  /** Rebuilt PDF bytes (same pages, fresh file structure). */
  bytes: Uint8Array;
  pages: number;
};

/**
 * Repair a damaged PDF by parsing it and writing it out again with a
 * fresh file structure. This fixes the common damage — a broken
 * cross-reference table, trailing junk after the end marker, a missing
 * trailer — because the rebuilt file has none of the old structure in it.
 * It cannot recover pages whose content is unreadable, and it cannot open
 * a password-protected PDF: those fail here with a plain-English error
 * instead of a silent bad file. Deliberately NOT the shared load() helper:
 * that one passes ignoreEncryption, which would silently "repair" an
 * encrypted file into an unprotected copy.
 */
export async function repairPdf(bytes: Uint8Array): Promise<RepairReport> {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes);
  } catch {
    throw new Error(
      "This PDF could not be read — its structure is too damaged to rebuild, or it is password-protected. Try the original file again, or ask whoever made it for a fresh copy.",
    );
  }
  const pages = doc.getPageCount();
  if (pages === 0) throw new Error("This PDF has no pages, so there is nothing to repair.");
  return { bytes: await doc.save({ useObjectStreams: true }), pages };
}
