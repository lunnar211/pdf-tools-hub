import type { Metadata } from "next";
import { ToolShell } from "./tool-shell";
import { ToolMasthead } from "./tool-masthead";
import { AdSlot } from "./ad-slot";
import { Reveal } from "./motion/Reveal";
import { PDF_KINDS } from "@/lib/file-detect";
import type { ToolSlug } from "@/lib/site";
import type { ToolContent } from "@/lib/tool-content";

export function toolMetadata(c: ToolContent): Metadata {
  return {
    title: `${c.title} — Free Online | PDF Tools Hub`,
    description: c.meta,
    alternates: { canonical: `/${c.slug}` },
    openGraph: { title: `${c.title} | PDF Tools Hub`, description: c.meta, type: "website", url: `/${c.slug}`, images: [{ url: `/og/${c.slug}.jpg`, width: 1200, height: 630 }] },
  };
}

export function ToolPage({ c, rangesField, downsampleField, reorderable, pageStrip }: { c: ToolContent; rangesField?: boolean; downsampleField?: boolean; reorderable?: boolean; pageStrip?: boolean }) {
  const faqJson = {
    "@context": "https://schema.org", "@type": "FAQPage",
    mainEntity: c.faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
  const appJson = {
    "@context": "https://schema.org", "@type": "SoftwareApplication",
    name: `PDF Tools Hub — ${c.title}`, applicationCategory: "UtilitiesApplication", operatingSystem: "Web",
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  };
  const extraFields = rangesField ? (
    <div className="mt-4">
      <label htmlFor="ranges" className="block font-bold text-slate-900 dark:text-white">Page ranges</label>
      <input id="ranges" name="ranges" required placeholder="Example: 1-3,5" inputMode="text" autoComplete="off"
        className="mt-1 min-h-[44px] w-full rounded-lg border-2 border-[#99f6e4] bg-white px-3 py-2 text-slate-900 dark:border-teal-800 dark:bg-slate-800 dark:text-white" />
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Numbers, dashes for a span, commas between ranges. Example: 1-3,5</p>
    </div>
  ) : downsampleField ? (
    <div className="mt-4">
      <label htmlFor="downsample" className="block font-bold text-slate-900 dark:text-white">Image quality</label>
      <select id="downsample" name="downsample" defaultValue="off"
        className="mt-1 min-h-[44px] w-full rounded-lg border-2 border-[#99f6e4] bg-white px-3 py-2 text-slate-900 dark:border-teal-800 dark:bg-slate-800 dark:text-white">
        <option value="off">Keep images as they are</option>
        <option value="150">Smaller images — max 150 DPI (good for email)</option>
        <option value="72">Smallest images — max 72 DPI (smallest file)</option>
      </select>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Large JPEG photos are resized to the DPI you pick; other images are left as they are. Text and layout never change.</p>
    </div>
  ) : undefined;
  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJson) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(appJson) }} />
      <ToolMasthead family={c.family} title={c.title} description={c.description} limits={c.limits} receipt={`${c.slug} · free · in your browser or in memory on our server`} />
      <div className="mt-6">
        <ToolShell endpoint={c.endpoint} accept={c.accept} multiple={c.multiple} fieldName={c.fieldName} resultLabel={c.resultLabel}
          toolSlug={c.slug as ToolSlug}
          allowedKinds={c.slug === "word-to-pdf" ? ["zip"] : PDF_KINDS}
          maxBytes={Math.floor(4.5 * 1024 * 1024)} maxFiles={c.multiple ? 20 : 1} maxTotalBytes={Math.floor(4.5 * 1024 * 1024)}
          reorderable={reorderable} pageStrip={pageStrip} minFiles={c.slug === "merge-pdf" ? 2 : 1}
          extraFields={extraFields}
        />
      </div>
      {/* Margin note (red pencil), not a card: what this tool can't do. */}
      <aside className="margin-note mt-6 text-slate-700 dark:text-slate-200" aria-label="What this tool can't do">
        <p className="font-mono text-xs font-bold uppercase tracking-widest text-[#c2410c] dark:text-[#fb923c]">Margin note — what this tool can&apos;t do</p>
        <p className="mt-1">{c.note}</p>
      </aside>
      <AdSlot />
      <section className="mt-10" aria-label="How to use this tool">
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">How it works</h2>
        <ol className="mt-4 space-y-3">
          {c.howTo.map((s, i) => (
            <li key={i} className="flex gap-3">
              <span className="shrink-0 font-mono text-sm font-bold text-[#c2410c] dark:text-[#fb923c]" aria-hidden="true">{String(i + 1).padStart(2, "0")}.</span>
              <span className="pt-0.5 text-slate-700 dark:text-slate-200">{s}</span>
            </li>
          ))}
        </ol>
      </section>
      <section className="mt-10" aria-label="Good uses for this tool">
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Good uses</h2>
        <ul className="mt-4 list-disc space-y-2 pl-6 text-slate-700 dark:text-slate-200">{c.useCases.map((u) => <li key={u}>{u}</li>)}</ul>
      </section>
      <section className="mt-10" aria-label="Frequently asked questions">
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Frequently asked questions</h2>
        <div className="mt-4 space-y-4">
          {c.faqs.map((f, i) => (
            <Reveal key={f.q} delay={i * 0.03}>
            <div className="rounded-xl border border-[#99f6e4] bg-white p-4 dark:border-teal-900 dark:bg-slate-900">
              <h3 className="font-bold text-slate-900 dark:text-white">{f.q}</h3>
              <p className="mt-1 text-slate-600 dark:text-slate-300">{f.a}</p>
            </div>
            </Reveal>
          ))}
        </div>
      </section>
      <p className="mt-10 rounded-xl bg-[#f0fdfa] p-4 text-sm text-slate-600 dark:bg-teal-950 dark:text-slate-300">
        Files are processed in memory on our server and never stored — nothing is written to disk.
        Uploaded files are never listed or shared publicly.
      </p>
    </main>
  );
}
