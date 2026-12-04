// Homepage universal drop zone: drop one PDF, then pick the tool to open
// it in. The file is held in memory only (lib/dropped-file) and consumed
// once by the tool page — it is never uploaded by this component.
"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { TOOLS } from "@/lib/site";
import { setDroppedFile } from "@/lib/dropped-file";

const PDF_TOOLS = TOOLS.filter((t) => t.slug !== "image-to-pdf" && t.slug !== "text-to-pdf" && t.slug !== "word-to-pdf");

export function HomeDropZone() {
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const acceptFile = (f: File | undefined) => {
    if (!f) return;
    if (f.type !== "application/pdf" && !f.name.toLowerCase().endsWith(".pdf")) {
      setError("That is not a PDF. Drop a PDF file to use this tray.");
      return;
    }
    if (f.size > 25 * 1024 * 1024) {
      setError("That PDF is over 25 MB — the browser tools accept up to 25 MB.");
      return;
    }
    setError("");
    setFile(f);
  };

  const openIn = (slug: string) => {
    if (!file) return;
    setDroppedFile(file);
    router.push(`/${slug}`);
  };

  return (
    <div className="rounded-2xl border-2 border-[#0d9488] bg-white p-5 dark:border-teal-700 dark:bg-slate-900">
      <div
        role="button"
        tabIndex={0}
        aria-label="Drop a PDF here to open it in a tool"
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          acceptFile(e.dataTransfer.files[0]);
        }}
        className={`cursor-pointer rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
          dragging ? "border-[#0f766e] bg-[#f0fdfa] dark:bg-teal-950" : "border-[#99f6e4] bg-[#f0fdfa]/50 dark:border-teal-900 dark:bg-slate-900"
        }`}
      >
        <Upload size={26} className="mx-auto text-[#0f766e] dark:text-[#5eead4]" aria-hidden="true" />
        <p className="mt-2 text-lg font-bold text-[#0f766e] dark:text-[#5eead4]">
          {file ? file.name : "Drop a PDF here, or click to choose one"}
        </p>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          {file ? "Now pick a tool below — the file opens in it, still on your device." : "One PDF, up to 25 MB. Nothing is uploaded."}
        </p>
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={(e) => {
            acceptFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{error}</p>
      )}
      {file && (
        <div className="mt-4">
          <p className="font-mono text-xs font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Open in a tool</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {PDF_TOOLS.map((t) => (
              <button
                key={t.slug}
                type="button"
                onClick={() => openIn(t.slug)}
                className="inline-flex min-h-[44px] items-center rounded-lg border-2 border-[#99f6e4] px-3 py-1.5 text-sm font-semibold text-[#0f766e] hover:bg-[#f0fdfa] dark:border-teal-900 dark:text-[#5eead4] dark:hover:bg-teal-950"
              >
                {t.title}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setFile(null)} className="mt-3 min-h-[44px] text-sm font-semibold text-red-700 underline dark:text-red-400">
            Remove file
          </button>
        </div>
      )}
    </div>
  );
}
