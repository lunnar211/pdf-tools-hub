import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { validateUpload, fileResponse, errorResponse, MAX_SERVER_BYTES } from "@/lib/files";
import { getFiles, genericError } from "@/lib/api-helpers";
import { toolGate } from "@/lib/tool-gate";
import { recordCurrentUserJob } from "@/lib/jobs";
import { logError } from "@/lib/admin";

export const runtime = "nodejs";
const schema = z.object({ files: z.array(z.instanceof(File)).min(2).max(20) });

export async function POST(req: Request) {
  try {
    const blocked = await toolGate(req, "merge-pdf");
    if (blocked) return blocked;
    const { files, error } = await getFiles(req, "files");
    if (error) return error;
    const parsed = schema.safeParse({ files });
    if (!parsed.success) return errorResponse("Add at least 2 PDFs to merge.", 400);
    // M5: the whole request body must fit Vercel's ~4.5 MB serverless cap.
    const totalBytes = files.reduce((s, f) => s + f.size, 0);
    if (totalBytes > MAX_SERVER_BYTES) return errorResponse("The files together are too large for merging (maximum 4.5 MB in total).", 400);
    const out = await PDFDocument.create();
    for (const file of files) {
      const buf = Buffer.from(await file.arrayBuffer());
      const bad = validateUpload(buf, file.type, ["pdf"], MAX_SERVER_BYTES);
      if (bad) return errorResponse(bad, 400);
      const src = await PDFDocument.load(new Uint8Array(buf));
      const pages = await out.copyPages(src, src.getPageIndices());
      pages.forEach((p) => out.addPage(p));
    }
    const bytes = await out.save();
    await recordCurrentUserJob("merge-pdf", "SUCCESS");
    return fileResponse(bytes, "merged.pdf", "application/pdf");
  } catch (err) {
    void logError("merge-pdf", err instanceof Error ? err.message : "unknown error");
    await recordCurrentUserJob("merge-pdf", "FAILED");
    return genericError();
  }
}
