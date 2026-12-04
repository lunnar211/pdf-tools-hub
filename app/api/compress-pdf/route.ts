import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { validateUpload, fileResponse, errorResponse, MAX_SERVER_BYTES } from "@/lib/files";
import { getFiles, genericError } from "@/lib/api-helpers";
import { toolGate } from "@/lib/tool-gate";
import { recordCurrentUserJob } from "@/lib/jobs";
import { logError } from "@/lib/admin";
import { downsamplePdfImages } from "@/lib/pdf-downsample";

export const runtime = "nodejs";
const schema = z.object({
  file: z.instanceof(File),
  downsample: z.enum(["off", "150", "72"]).optional().default("off"),
});

export async function POST(req: Request) {
  try {
    const blocked = await toolGate(req, "compress-pdf");
    if (blocked) return blocked;
    const { files, error, form } = await getFiles(req, "file");
    if (error) return error;
    const file = files[0];
    const parsed = schema.safeParse({ file, downsample: form?.get("downsample") ?? undefined });
    if (!parsed.success) return errorResponse("Invalid image quality option.", 400);
    const buf = Buffer.from(await file.arrayBuffer());
    const bad = validateUpload(buf, file.type, ["pdf"], MAX_SERVER_BYTES);
    if (bad) return errorResponse(bad, 400);
    const doc = await PDFDocument.load(new Uint8Array(buf));
    let downsampled = 0;
    let imagesTotal = 0;
    if (parsed.data.downsample !== "off") {
      const stats = await downsamplePdfImages(doc, Number(parsed.data.downsample));
      downsampled = stats.downsampled;
      imagesTotal = stats.total;
    }
    const out = await doc.save({ useObjectStreams: true });
    const res = fileResponse(out, file.name.replace(/\.pdf$/i, "") + "-compressed.pdf", "application/pdf");
    res.headers.set("X-Input-Bytes", String(buf.length));
    res.headers.set("X-Output-Bytes", String(out.length));
    res.headers.set("X-Images-Downsampled", String(downsampled));
    res.headers.set("X-Images-Total", String(imagesTotal));
    await recordCurrentUserJob("compress-pdf", "SUCCESS");
    return res;
  } catch (err) {
    void logError("compress-pdf", err instanceof Error ? err.message : "unknown error");
    await recordCurrentUserJob("compress-pdf", "FAILED");
    return genericError();
  }
}
