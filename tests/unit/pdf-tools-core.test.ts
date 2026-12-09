// Unit tests for the new browser PDF tools' core logic (pdf-lib only,
// so they run in Node): page specs, extract/delete, odd/even, interleave,
// metadata, stamps, geometry, N-up, booklet, text/Markdown to PDF,
// annotations, inspector, word counts.
import { describe, it, expect } from "vitest";
import { PDFDocument } from "pdf-lib";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import {
  parsePageSpec, extractPages, deletePages, oddEvenPages, interleavePdfs,
  getMetadata, setMetadata, stampTextForPage, stampPdf, changePageGeometry,
  nUpPdf, bookletPdf, textToPdf, markdownToBlocks, annotatePdf, inspectPdf,
  countWords, repairPdf,
} from "@/lib/pdf-tools-core";

async function makePdf(pages: number, title?: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) {
    const page = doc.addPage([595, 842]);
    page.drawText(`Test page ${i + 1}`, { x: 50, y: 800, size: 24 });
  }
  if (title) doc.setTitle(title);
  return doc.save();
}

async function pageCount(bytes: Uint8Array): Promise<number> {
  return (await PDFDocument.load(bytes)).getPageCount();
}

async function extractText(bytes: Uint8Array): Promise<string> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise;
  let out = "";
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    out += tc.items.map((i) => ("str" in i ? i.str : "")).join(" ") + "\n";
  }
  return out;
}

describe("parsePageSpec", () => {
  it("parses ranges and single pages", () => {
    expect(parsePageSpec("1-3,5", 10)).toEqual([0, 1, 2, 4]);
    expect(parsePageSpec("2", 10)).toEqual([1]);
    expect(parsePageSpec(" 1 , 3 ", 10)).toEqual([0, 2]);
  });
  it("rejects out-of-range, invalid and duplicate pages", () => {
    expect(() => parsePageSpec("0", 5)).toThrow();
    expect(() => parsePageSpec("6", 5)).toThrow();
    expect(() => parsePageSpec("3-2", 5)).toThrow();
    expect(() => parsePageSpec("abc", 5)).toThrow();
    expect(() => parsePageSpec("1,1", 5)).toThrow();
    expect(() => parsePageSpec("", 5)).toThrow();
  });
});

describe("extract / delete / odd-even / interleave", () => {
  it("extracts the listed pages in order", async () => {
    const src = await makePdf(5);
    const out = await extractPages(src, [4, 0]);
    expect(await pageCount(out)).toBe(2);
    expect(await extractText(out)).toContain("Test page 5");
    expect(await extractText(out)).toContain("Test page 1");
  });
  it("deletes pages and refuses to delete them all", async () => {
    const src = await makePdf(4);
    const out = await deletePages(src, [1, 3]);
    expect(await pageCount(out)).toBe(2);
    await expect(deletePages(src, [0, 1, 2, 3])).rejects.toThrow();
  });
  it("keeps odd or even pages", async () => {
    const src = await makePdf(5);
    expect(await pageCount(await oddEvenPages(src, "odd"))).toBe(3);
    expect(await pageCount(await oddEvenPages(src, "even"))).toBe(2);
  });
  it("interleaves two PDFs page by page", async () => {
    const a = await makePdf(3);
    const b = await makePdf(2);
    const out = await interleavePdfs(a, b);
    expect(await pageCount(out)).toBe(5);
  });
});

describe("metadata", () => {
  it("reads and writes title/author/subject/keywords", async () => {
    const src = await makePdf(1, "Old title");
    const before = await getMetadata(src);
    expect(before.title).toBe("Old title");
    const out = await setMetadata(src, { title: "New title", author: "Dipesh", keywords: "a, b" });
    const after = await getMetadata(out);
    expect(after.title).toBe("New title");
    expect(after.author).toBe("Dipesh");
    expect(after.keywords).toBe("a b"); // pdf-lib stores keywords space-separated
  });
  it("clears every field when removing metadata", async () => {
    const src = await makePdf(1, "T");
    const out = await setMetadata(src, { title: "", author: "", subject: "", keywords: "", creator: "", producer: "" }, true);
    const after = await getMetadata(out);
    expect(after.title).toBe("");
    expect(after.author).toBe("");
  });
});

describe("stamps", () => {
  it("builds page, date and Bates text", () => {
    expect(stampTextForPage({ kind: "page", text: "", position: "bottom-center" }, 1, 5)).toBe("Page 2 of 5");
    expect(stampTextForPage({ kind: "bates", text: "", prefix: "DOC-", startAt: 7, digits: 4, position: "bottom-center" }, 0, 5)).toBe("DOC-0007");
    expect(stampTextForPage({ kind: "date", text: "", position: "top-left", dateFormat: "iso" }, 0, 1, new Date(2026, 11, 4))).toBe("2026-12-04");
  });
  it("stamps every page without changing the page count", async () => {
    const src = await makePdf(3);
    const out = await stampPdf(src, { kind: "bates", text: "", prefix: "DOC-", position: "bottom-center" });
    expect(await pageCount(out)).toBe(3);
    const text = await extractText(out);
    expect(text).toContain("DOC-0001");
    expect(text).toContain("DOC-0003");
  });
});

describe("geometry / N-up / booklet", () => {
  it("resizes pages to Letter", async () => {
    const src = await makePdf(2);
    const out = await changePageGeometry(src, { mode: "resize", sizeKey: "letter" });
    const doc = await PDFDocument.load(out);
    const { width, height } = doc.getPages()[0].getSize();
    expect(Math.round(width)).toBe(612);
    expect(Math.round(height)).toBe(792);
  });
  it("adds margins around pages", async () => {
    const src = await makePdf(1);
    const out = await changePageGeometry(src, { mode: "margins", margin: 36 });
    const doc = await PDFDocument.load(out);
    const { width } = doc.getPages()[0].getSize();
    expect(Math.round(width)).toBe(595 + 72);
  });
  it("packs 4 pages onto 1 sheet with N-up", async () => {
    const src = await makePdf(4);
    expect(await pageCount(await nUpPdf(src, 4))).toBe(1);
    expect(await pageCount(await nUpPdf(src, 2))).toBe(2);
  });
  it("imposes a booklet (4 pages -> 2 landscape sheets)", async () => {
    const src = await makePdf(4);
    const out = await bookletPdf(src);
    expect(await pageCount(out)).toBe(2);
    const doc = await PDFDocument.load(out);
    const { width, height } = doc.getPages()[0].getSize();
    expect(Math.round(width)).toBe(595 * 2);
    expect(Math.round(height)).toBe(842);
  });
  it("pads a 5-page booklet to 8 pages -> 4 sheets", async () => {
    const src = await makePdf(5);
    expect(await pageCount(await bookletPdf(src))).toBe(4);
  });
});

describe("text / Markdown to PDF", () => {
  it("turns plain text into a paginated PDF", async () => {
    const out = await textToPdf("Hello world\nSecond line");
    expect(await pageCount(out)).toBe(1);
    expect(await extractText(out)).toContain("Hello world");
  });
  it("parses Markdown headings, bullets and code", () => {
    const blocks = markdownToBlocks("# Title\n\n- one\n- two\n\n```\ncode\n```");
    expect(blocks[0].text).toBe("Title");
    expect(blocks[0].size).toBe(22);
    expect(blocks.some((b) => b.text.startsWith("•"))).toBe(true);
    expect(blocks.some((b) => b.mono && b.text === "code")).toBe(true);
  });
  it("renders Markdown headings into the PDF", async () => {
    const out = await textToPdf("# My heading\n\nBody text", { markdown: true, title: "Doc" });
    const text = await extractText(out);
    expect(text).toContain("My heading");
    expect(text).toContain("Body text");
    expect((await getMetadata(out)).title).toBe("Doc");
  });
  it("rejects empty text", async () => {
    await expect(textToPdf("   ")).rejects.toThrow();
  });
});

describe("annotate + inspect + counts", () => {
  it("burns a highlight into the PDF", async () => {
    const src = await makePdf(1);
    const out = await annotatePdf(src, [
      { pageIndex: 0, type: "highlight", x: 40, y: 750, width: 200, height: 20 },
      { pageIndex: 0, type: "text", x: 40, y: 700, width: 100, height: 14, text: "Note here" },
    ]);
    expect(await pageCount(out)).toBe(1);
    expect(await extractText(out)).toContain("Note here");
  });
  it("inspects page count, version, sizes and fonts honestly", async () => {
    const src = await makePdf(2, "Inspect me");
    const info = await inspectPdf(src);
    expect(info.pageCount).toBe(2);
    expect(info.version).toMatch(/^1\./);
    expect(info.pages[0].orientation).toBe("portrait");
    expect(info.metadata.title).toBe("Inspect me");
    expect(info.fileSize).toBeGreaterThan(0);
    expect(Array.isArray(info.fonts)).toBe(true);
  });
  it("counts words and characters", () => {
    expect(countWords("one two three")).toEqual({ words: 3, chars: 13, charsNoSpaces: 11, lines: 1 });
    expect(countWords("")).toEqual({ words: 0, chars: 0, charsNoSpaces: 0, lines: 0 });
  });
});

describe("repair", () => {
  it("rebuilds a valid PDF with the same pages and text", async () => {
    const src = await makePdf(3, "Repair me");
    const { bytes, pages } = await repairPdf(src);
    expect(pages).toBe(3);
    expect(new TextDecoder("ascii").decode(bytes.subarray(0, 4))).toBe("%PDF");
    expect(await pageCount(bytes)).toBe(3);
    expect(await extractText(bytes)).toContain("Test page 2");
    expect((await getMetadata(bytes)).title).toBe("Repair me");
  });
  it("repairs a PDF with junk trailing after the end marker", async () => {
    const src = await makePdf(2);
    const junk = new TextEncoder().encode("GARBAGE-TRAILING-JUNK-".repeat(20));
    const damaged = new Uint8Array(src.length + junk.length);
    damaged.set(src);
    damaged.set(junk, src.length);
    const { bytes, pages } = await repairPdf(damaged);
    expect(pages).toBe(2);
    expect(await pageCount(bytes)).toBe(2);
  });
  it("rejects bytes that are not a PDF at all", async () => {
    await expect(repairPdf(new TextEncoder().encode("this is not a pdf"))).rejects.toThrow(
      /could not be read/,
    );
  });
});
