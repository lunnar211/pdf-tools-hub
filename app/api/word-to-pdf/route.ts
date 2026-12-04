import mammoth from "mammoth";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { z } from "zod";
import { validateUpload, fileResponse, errorResponse, outputName, MAX_SERVER_BYTES } from "@/lib/files";
import { getFiles, genericError } from "@/lib/api-helpers";
import { toolGate } from "@/lib/tool-gate";
import { recordCurrentUserJob } from "@/lib/jobs";
import { logError } from "@/lib/admin";

export const runtime = "nodejs";
const schema = z.object({ file: z.instanceof(File) });

type Block = { kind: "h1" | "h2" | "h3" | "p"; segments: { text: string; bold: boolean; italic: boolean }[] };

// L2: decode the common HTML entities mammoth can emit (named, decimal
// and hex numeric), not just the four the old code handled.
const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", copy: "©", reg: "®",
  trade: "™", hellip: "…", mdash: "—", ndash: "–", lsquo: "‘", rsquo: "’",
  ldquo: "“", rdquo: "”", laquo: "«", raquo: "»", times: "×", divide: "÷",
  plusmn: "±", deg: "°", micro: "µ", para: "¶", sect: "§", bull: "•",
  ensp: " ", emsp: " ", thinsp: " ",
};
export function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, n) => {
      const cp = parseInt(n, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => {
      const cp = parseInt(n, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&([a-zA-Z]+);/g, (_, name) => NAMED_ENTITIES[name] ?? `&${name};`);
}

function parseHtml(html: string): Block[] {
  const blocks: Block[] = [];
  const re = /<(h1|h2|h3|p)[^>]*>([\s\S]*?)<\/\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const kind = m[1] as Block["kind"];
    const inner = m[2].replace(/<br\s*\/?>/gi, " ");
    const segments: Block["segments"] = [];
    const segRe = /<(strong|b|em|i)>([\s\S]*?)<\/\1>|([^<]+)/gi;
    let s: RegExpExecArray | null;
    while ((s = segRe.exec(inner))) {
      const text = decodeEntities(s[2] ?? s[3] ?? "");
      if (!text) continue;
      segments.push({ text, bold: s[1] === "strong" || s[1] === "b", italic: s[1] === "em" || s[1] === "i" });
    }
    if (segments.length) blocks.push({ kind, segments });
  }
  return blocks;
}

export async function POST(req: Request) {
  try {
    const blocked = await toolGate(req, "word-to-pdf");
    if (blocked) return blocked;
    const { files, error } = await getFiles(req, "file");
    if (error) return error;
    const file = files[0];
    const parsed = schema.safeParse({ file });
    if (!parsed.success) return errorResponse("No file was uploaded.", 400);
    const buf = Buffer.from(await file.arrayBuffer());
    const bad = validateUpload(buf, file.type, ["docx"], MAX_SERVER_BYTES);
    if (bad) return errorResponse(bad, 400);
    const { value: html } = await mammoth.convertToHtml({ buffer: buf });
    const blocks = parseHtml(html);
    if (blocks.length === 0) return errorResponse("No readable text was found in this Word document.", 400);

    const doc = await PDFDocument.create();
    const regular = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const italic = await doc.embedFont(StandardFonts.HelveticaOblique);
    const boldItalic = await doc.embedFont(StandardFonts.HelveticaBoldOblique);
    const W = 595.28, H = 841.89, MARGIN = 50, MAXW = W - MARGIN * 2;
    let page = doc.addPage([W, H]);
    let y = H - MARGIN;
    const fontFor = (b: boolean, i: boolean) => (b && i ? boldItalic : b ? bold : i ? italic : regular);
    const sizeFor = (k: Block["kind"]) => (k === "h1" ? 20 : k === "h2" ? 16 : k === "h3" ? 13 : 11);
    const wrap = (text: string, font: ReturnType<typeof fontFor>, size: number): string[] => {
      const words = text.split(/\s+/).filter(Boolean);
      const lines: string[] = []; let line = "";
      for (const w of words) {
        const test = line ? `${line} ${w}` : w;
        if (font.widthOfTextAtSize(test, size) > MAXW && line) { lines.push(line); line = w; }
        else line = test;
      }
      if (line) lines.push(line);
      return lines;
    };
    for (const block of blocks) {
      const size = sizeFor(block.kind);
      const gap = block.kind === "p" ? 6 : 10;
      for (const seg of block.segments) {
        const font = fontFor(seg.bold, seg.italic);
        for (const line of wrap(seg.text, font, size)) {
          const lh = size * 1.4;
          if (y - lh < MARGIN) { page = doc.addPage([W, H]); y = H - MARGIN; }
          page.drawText(line, { x: MARGIN, y, size, font, color: rgb(0.09, 0.09, 0.09) });
          y -= lh;
        }
      }
      y -= gap;
      if (y < MARGIN) { page = doc.addPage([W, H]); y = H - MARGIN; }
    }
    const out = await doc.save();
    await recordCurrentUserJob("word-to-pdf", "SUCCESS");
    return fileResponse(out, outputName(file.name, "-converted", "pdf"), "application/pdf");
  } catch (err) {
    void logError("word-to-pdf", err instanceof Error ? err.message : "unknown error");
    await recordCurrentUserJob("word-to-pdf", "FAILED");
    return genericError();
  }
}
