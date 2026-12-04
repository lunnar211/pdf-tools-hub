import { PDFDocument } from "pdf-lib";
import JSZip from "jszip";
import { z } from "zod";
import { validateUpload, fileResponse, errorResponse, parseRanges, rangeSchema, MAX_SERVER_BYTES } from "@/lib/files";
import { genericError } from "@/lib/api-helpers";
import { toolGate } from "@/lib/tool-gate";
import { recordCurrentUserJob } from "@/lib/jobs";
import { logError } from "@/lib/admin";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const blocked = await toolGate(req, "split-pdf");
    if (blocked) return blocked;
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return errorResponse("Could not read the uploaded form.", 400);
    }
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return errorResponse("No file was uploaded.", 400);
    const parsed = z.object({ ranges: rangeSchema }).safeParse({ ranges: form.get("ranges") });
    if (!parsed.success) return errorResponse("Page ranges must look like 1-3,5", 400);
    const buf = Buffer.from(await file.arrayBuffer());
    const bad = validateUpload(buf, file.type, ["pdf"], MAX_SERVER_BYTES);
    if (bad) return errorResponse(bad, 400);
    const src = await PDFDocument.load(new Uint8Array(buf));
    const { ranges, error } = parseRanges(parsed.data.ranges, src.getPageCount());
    if (error) return errorResponse(error, 400);
    // M9: cap total emitted pages (ranges no longer overlap, so this is a
    // plain sum) so one request cannot amplify a small PDF into a huge ZIP.
    const totalPages = ranges.reduce((s, [a, b]) => s + (b - a + 1), 0);
    if (totalPages > 500) return errorResponse("Those ranges would emit too many pages (maximum 500 pages in total).", 400);
    const zip = new JSZip();
    for (const [start, end] of ranges) {
      const part = await PDFDocument.create();
      const pages = await part.copyPages(src, Array.from({ length: end - start + 1 }, (_, i) => start - 1 + i));
      pages.forEach((p) => part.addPage(p));
      zip.file(`pages-${start}-${end}.pdf`, await part.save());
    }
    const zipBytes = await zip.generateAsync({ type: "uint8array" });
    if (zipBytes.length > 25 * 1024 * 1024) return errorResponse("The split output is too large (maximum 25 MB). Use smaller ranges.", 400);
    await recordCurrentUserJob("split-pdf", "SUCCESS");
    return fileResponse(zipBytes, "split-pdfs.zip", "application/zip");
  } catch (err) {
    void logError("split-pdf", err instanceof Error ? err.message : "unknown error");
    await recordCurrentUserJob("split-pdf", "FAILED");
    return genericError();
  }
}
