// E2E for the new browser tools (Group A + Inspector). Fixtures are
// generated in-test with pdf-lib so no binary fixtures live in the repo.
import { test, expect, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { readFile } from "node:fs/promises";

async function makePdf(pages: number): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) {
    const page = doc.addPage([595, 842]);
    page.drawText(`Test page ${i + 1}`, { x: 50, y: 800, size: 24 });
  }
  return Buffer.from(await doc.save());
}

async function pageCountOf(bytes: Uint8Array): Promise<number> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise;
  return doc.numPages;
}

async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise;
  let out = "";
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    out += tc.items.map((i) => ("str" in i ? i.str : "")).join(" ") + "\n";
  }
  return out;
}

async function uploadPdf(page: Page, buffer: Buffer, name = "test.pdf") {
  const input = page.locator('input[type="file"]').first();
  await input.setInputFiles([{ name, buffer, mimeType: "application/pdf" }]);
}

async function downloadAfter(page: Page, click: () => Promise<void>): Promise<Buffer> {
  const downloadPromise = page.waitForEvent("download", { timeout: 30_000 });
  await click();
  const download = await downloadPromise;
  const path = await download.path();
  return readFile(path!);
}

test("extract-pages keeps only the listed pages", async ({ page }) => {
  await page.goto("/extract-pages");
  await uploadPdf(page, await makePdf(4));
  await page.locator("#page-spec").fill("1-2");
  const bytes = await downloadAfter(page, () => page.getByRole("button", { name: "Extract pages" }).click());
  expect(bytes.subarray(0, 4).toString("ascii")).toBe("%PDF");
  expect(await pageCountOf(bytes)).toBe(2);
  const text = await extractPdfText(bytes);
  expect(text).toContain("Test page 1");
  expect(text).toContain("Test page 2");
  expect(text).not.toContain("Test page 4");
});

test("delete-pages drops the listed pages", async ({ page }) => {
  await page.goto("/delete-pages");
  await uploadPdf(page, await makePdf(3));
  await page.locator("#page-spec").fill("2");
  const bytes = await downloadAfter(page, () => page.getByRole("button", { name: "Delete pages" }).click());
  expect(await pageCountOf(bytes)).toBe(2);
  const text = await extractPdfText(bytes);
  expect(text).toContain("Test page 1");
  expect(text).toContain("Test page 3");
  expect(text).not.toContain("Test page 2");
});

test("pdf-to-text extracts text with word counts", async ({ page }) => {
  await page.goto("/pdf-to-text");
  await uploadPdf(page, await makePdf(3));
  await page.getByRole("button", { name: "Extract text" }).click();
  const area = page.locator("#extracted-text");
  await expect(area).toBeVisible();
  await expect(area).toHaveValue(/Test page 1/);
  await expect(page.getByText(/3 pages/)).toBeVisible();
  await expect(page.getByText("3 pages · 21 words · 82 characters")).toBeVisible();
});

test("stamp-pdf adds a text stamp to every page", async ({ page }) => {
  await page.goto("/stamp-pdf");
  await uploadPdf(page, await makePdf(2));
  const bytes = await downloadAfter(page, () => page.getByRole("button", { name: "Stamp PDF" }).click());
  expect(bytes.subarray(0, 4).toString("ascii")).toBe("%PDF");
  expect(await pageCountOf(bytes)).toBe(2);
  expect(await extractPdfText(bytes)).toContain("DRAFT");
});

test("sign-pdf places a typed signature on the PDF", async ({ page }) => {
  await page.goto("/sign-pdf");
  await uploadPdf(page, await makePdf(1));
  await expect(page.getByText("Draw your signature", { exact: true })).toBeVisible();
  await page.locator("#sign-name").fill("Dipesh Karki");
  const bytes = await downloadAfter(page, () => page.getByRole("button", { name: "Add signature" }).click());
  expect(bytes.subarray(0, 4).toString("ascii")).toBe("%PDF");
  expect(await extractPdfText(bytes)).toContain("Dipesh Karki");
});

test("text-to-pdf builds a PDF from pasted text", async ({ page }) => {
  await page.goto("/text-to-pdf");
  await page.locator("#ttp-text").fill("# My heading\n\nHello from the test.");
  const bytes = await downloadAfter(page, () => page.getByRole("button", { name: "Create PDF" }).click());
  expect(bytes.subarray(0, 4).toString("ascii")).toBe("%PDF");
  expect(await extractPdfText(bytes)).toContain("My heading");
  expect(await extractPdfText(bytes)).toContain("Hello from the test.");
});

test("pdf-inspector reports page count, version and sizes", async ({ page }) => {
  await page.goto("/pdf-inspector");
  await uploadPdf(page, await makePdf(2));
  await page.getByRole("button", { name: "Inspect PDF" }).click();
  await expect(page.getByText("PDF version", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Page sizes" })).toBeVisible();
  await expect(page.getByText(/Page 1: 595 × 842 pt/)).toBeVisible();
});

test("pdf-to-png converts pages to a ZIP of PNGs", async ({ page }) => {
  await page.goto("/pdf-to-png");
  await uploadPdf(page, await makePdf(2));
  const bytes = await downloadAfter(page, () => page.getByRole("button", { name: "Convert to PNG" }).click());
  // Multi-page output is a ZIP (PK magic).
  expect(bytes.subarray(0, 2).toString("ascii")).toBe("PK");
  expect(bytes.length).toBeGreaterThan(1000);
});

test("repair-pdf rebuilds the file with the same pages", async ({ page }) => {
  await page.goto("/repair-pdf");
  await uploadPdf(page, await makePdf(2));
  const bytes = await downloadAfter(page, () => page.getByRole("button", { name: "Repair PDF" }).click());
  expect(bytes.subarray(0, 4).toString("ascii")).toBe("%PDF");
  expect(await pageCountOf(bytes)).toBe(2);
  const text = await extractPdfText(bytes);
  expect(text).toContain("Test page 1");
  expect(text).toContain("Test page 2");
  await expect(page.getByText(/2 pages recovered/)).toBeVisible();
});

test("flatten-pdf turns pages into pictures with no text layer", async ({ page }) => {
  await page.goto("/flatten-pdf");
  await uploadPdf(page, await makePdf(2));
  const bytes = await downloadAfter(page, () => page.getByRole("button", { name: "Flatten PDF" }).click());
  expect(bytes.subarray(0, 4).toString("ascii")).toBe("%PDF");
  expect(await pageCountOf(bytes)).toBe(2);
  const text = await extractPdfText(bytes);
  expect(text).not.toContain("Test page 1");
  expect(text).not.toContain("Test page 2");
  await expect(page.getByText(/Flattened 2 pages at 150 DPI/)).toBeVisible();
});

test("grayscale-pdf removes colour and keeps the page count", async ({ page }) => {
  await page.goto("/grayscale-pdf");
  await uploadPdf(page, await makePdf(2));
  const bytes = await downloadAfter(page, () =>
    page.getByRole("button", { name: "Make it black-and-white" }).click(),
  );
  expect(bytes.subarray(0, 4).toString("ascii")).toBe("%PDF");
  expect(await pageCountOf(bytes)).toBe(2);
  const text = await extractPdfText(bytes);
  expect(text).not.toContain("Test page 1");
  await expect(page.getByText(/Converted 2 pages to grey shades at 150 DPI/)).toBeVisible();
});

test("server-tool Convert stays disabled until enough files are chosen", async ({ page }) => {
  await page.goto("/merge-pdf");
  const convert = page.getByRole("button", { name: "Convert" });
  await expect(convert).toBeDisabled();
  await expect(page.getByText(/Choose at least 2 files first/)).toBeVisible();
  await uploadPdf(page, await makePdf(1), "one.pdf");
  await expect(convert).toBeDisabled();
  const input = page.locator('input[type="file"]').first();
  await input.setInputFiles([
    { name: "one.pdf", buffer: await makePdf(1), mimeType: "application/pdf" },
    { name: "two.pdf", buffer: await makePdf(1), mimeType: "application/pdf" },
  ]);
  await expect(convert).toBeEnabled();
});
