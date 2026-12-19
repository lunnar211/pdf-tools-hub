// Cmd/Ctrl+K command palette: jump to any tool from anywhere on the site.
// Local only — it filters the tool list in memory, no network, no account.
"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { TOOLS } from "@/lib/site";

// Synonyms people actually type, so "bates" finds Stamp and "jpg" finds the image tools.
const SYNONYMS: Record<string, string> = {
  "extract-pages": "pull out pages keep selected",
  "delete-pages": "remove drop pages",
  "pdf-to-text": "copy words extract text txt",
  "sign-pdf": "signature sign document",
  "pdf-metadata": "title author properties info",
  "stamp-pdf": "bates header footer date stamp number",
  "pdf-to-png": "png webp jpg image picture",
  "page-size": "a4 letter resize crop margins paper",
  "n-up-pdf": "booklet handout print multiple per sheet",
  "odd-even-pages": "odd even interleave front back scans",
  "text-to-pdf": "markdown md txt write create",
  "redact-pdf": "black out hide censor remove sensitive",
  "compare-pdfs": "diff changes versions",
  "annotate-pdf": "highlight underline draw notes markup",
  "pdf-viewer": "read view open fullscreen",
  "pdf-inspector": "inspect details fonts version sizes",
  "pdf-to-jpg": "jpg jpeg image picture",
  "image-to-pdf": "jpg jpeg png photo picture",
  "merge-pdf": "join combine",
  "split-pdf": "split ranges extract",
  "compress-pdf": "shrink smaller size",
  "rotate-pdf": "sideways upside down turn",
  "organize-pages": "reorder rearrange delete",
  "watermark-pdf": "draft confidential stamp",
  "page-numbers": "numbering paginate",
  "ocr-pdf": "scan searchable recognise text",
  "pdf-to-word": "docx word editable",
  "word-to-pdf": "docx document",
  "edit-pdf-text": "edit typo fix words",
  "repair-pdf": "fix damaged corrupt broken recover wont open",
  "flatten-pdf": "flatten rasterize image pages remove forms annotations",
  "grayscale-pdf": "grayscale greyscale black white bw colour color print ink monochrome",
};

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);

  const openPalette = () => {
    setQuery("");
    setActive(0);
    setOpen(true);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (open) setOpen(false);
        else openPalette();
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Focus the input when the palette opens (DOM sync only — no setState).
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(t);
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return TOOLS;
    return TOOLS.filter((t) =>
      `${t.title} ${t.short} ${t.slug} ${SYNONYMS[t.slug] ?? ""}`.toLowerCase().includes(q),
    );
  }, [query]);

  // Active row is clamped to the result list (derived, not an effect).
  const safeActive = results.length === 0 ? 0 : Math.min(active, results.length - 1);

  const go = (slug: string) => {
    setOpen(false);
    router.push(`/${slug}`);
  };

  return (
    <>
      <button
        type="button"
        onClick={openPalette}
        aria-label="Search tools (Ctrl+K)"
        className="hidden min-h-[44px] items-center gap-2 rounded-lg border-2 border-[#99f6e4] px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-[#f0fdfa] sm:inline-flex dark:border-teal-900 dark:text-slate-300 dark:hover:bg-teal-950"
      >
        <Search size={16} aria-hidden="true" /> Search tools
        <kbd className="rounded border border-[#99f6e4] bg-white px-1.5 py-0.5 font-mono text-xs dark:border-teal-800 dark:bg-slate-900">Ctrl K</kbd>
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-[15vh]" role="dialog" aria-modal="true" aria-label="Search tools" onClick={() => setOpen(false)}>
          <div className="w-full max-w-lg overflow-hidden rounded-xl border-2 border-[#99f6e4] bg-white shadow-xl dark:border-teal-800 dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 border-b border-[#99f6e4] px-4 py-3 dark:border-teal-800">
              <Search size={18} className="text-[#0f766e] dark:text-[#5eead4]" aria-hidden="true" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setActive((a) => Math.min(results.length - 1, a + 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setActive((a) => Math.max(0, a - 1));
                  } else if (e.key === "Enter" && results[safeActive]) {
                    go(results[safeActive].slug);
                  }
                }}
                placeholder="Type a tool name — try “bates”, “redact”, or “jpg”…"
                aria-label="Search all tools"
                className="min-h-[44px] flex-1 border-0 bg-transparent px-1 py-1 text-slate-900 outline-none dark:text-white"
              />
              <kbd className="rounded border border-[#99f6e4] px-1.5 py-0.5 font-mono text-xs text-slate-500 dark:border-teal-800">Esc</kbd>
            </div>
            <ul className="max-h-[50vh] overflow-y-auto p-2" role="listbox" aria-label="Tools">
              {results.length === 0 && (
                <li className="px-3 py-4 text-sm text-slate-600 dark:text-slate-300" role="status">
                  No tool matches “{query}”. Try “pdf”, “image”, or “pages”.
                </li>
              )}
              {results.map((t, i) => (
                <li key={t.slug} role="option" aria-selected={i === safeActive}>
                  <button
                    type="button"
                    onClick={() => go(t.slug)}
                    onMouseEnter={() => setActive(i)}
                    className={`flex min-h-[44px] w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left ${i === safeActive ? "bg-[#f0fdfa] dark:bg-teal-950" : ""}`}
                  >
                    <span className="font-bold text-slate-900 dark:text-white">{t.title}</span>
                    <span className="min-w-0 flex-1 truncate text-sm text-slate-600 dark:text-slate-300">{t.short}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="border-t border-[#99f6e4] px-4 py-2 font-mono text-xs text-slate-500 dark:border-teal-800">
              {results.length} of {TOOLS.length} tools · ↑↓ to choose · Enter to open
            </p>
          </div>
        </div>
      )}
    </>
  );
}
