export const SISTER_SITE_URL =
  process.env.NEXT_PUBLIC_SISTER_SITE_URL || "https://ai-studio-sandy-sigma.vercel.app";
export const LEADSFORCEGEN_URL =
  process.env.NEXT_PUBLIC_LEADSFORCEGEN_URL || "https://leadsforcegen.vercel.app";
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "";
export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL || "https://pdf-tools-hub-nine-lac.vercel.app";
export const SITE_NAME = "PDF Tools Hub";

export const TOOL_SLUGS = [
  "pdf-to-word",
  "edit-pdf-text",
  "word-to-pdf",
  "image-to-pdf",
  "merge-pdf",
  "split-pdf",
  "compress-pdf",
  "pdf-to-jpg",
  "rotate-pdf",
  "organize-pages",
  "watermark-pdf",
  "page-numbers",
  "ocr-pdf",
  "extract-pages",
  "delete-pages",
  "pdf-to-text",
  "sign-pdf",
  "pdf-metadata",
  "stamp-pdf",
  "pdf-to-png",
  "page-size",
  "n-up-pdf",
  "odd-even-pages",
  "text-to-pdf",
  "redact-pdf",
  "compare-pdfs",
  "annotate-pdf",
  "pdf-viewer",
  "pdf-inspector",
  "repair-pdf",
  "flatten-pdf",
  "grayscale-pdf",
] as const;

export type ToolSlug = (typeof TOOL_SLUGS)[number];

export type ToolFamily = "convert" | "organise" | "image";

export type ToolDef = {
  slug: ToolSlug; title: string; short: string; icon: string; family: ToolFamily;
};
export const TOOLS: ToolDef[] = [
  { slug: "pdf-to-word", title: "PDF to Word", short: "Extract the text from a PDF into an editable Word document.", icon: "file-text", family: "convert" },
  { slug: "edit-pdf-text", title: "Edit PDF text", short: "Click any line of text in a PDF and change the words, in your browser — same place, same size.", icon: "pencil", family: "organise" },
  { slug: "word-to-pdf", title: "Word to PDF", short: "Turn a Word document into a clean, shareable PDF.", icon: "file-down", family: "convert" },
  { slug: "image-to-pdf", title: "Image to PDF", short: "Combine JPG, PNG, WebP, BMP and HEIC photos into one PDF — converted in your browser.", icon: "image", family: "image" },
  { slug: "merge-pdf", title: "Merge PDF", short: "Join several PDFs into one file, in the order you choose.", icon: "combine", family: "organise" },
  { slug: "split-pdf", title: "Split PDF", short: "Pull out the pages you need as separate PDFs in a ZIP.", icon: "scissors", family: "organise" },
  { slug: "compress-pdf", title: "Compress PDF", short: "Shrink a PDF so it is easier to email and upload.", icon: "shrink", family: "organise" },
  { slug: "pdf-to-jpg", title: "PDF to JPG", short: "Turn PDF pages into JPG images, in your browser.", icon: "file-image", family: "image" },
  { slug: "rotate-pdf", title: "Rotate PDF", short: "Fix sideways or upside-down pages, in your browser.", icon: "rotate-cw", family: "organise" },
  { slug: "organize-pages", title: "Organize PDF pages", short: "Delete, reorder and rearrange pages, in your browser.", icon: "layout-grid", family: "organise" },
  { slug: "watermark-pdf", title: "Add watermark", short: "Stamp text diagonally across every page, in your browser.", icon: "droplet", family: "organise" },
  { slug: "page-numbers", title: "Add page numbers", short: "Number every page (Page X of Y), in your browser.", icon: "hash", family: "organise" },
  { slug: "ocr-pdf", title: "OCR: scanned PDF to searchable text", short: "Make scanned PDFs searchable and copyable, in your browser.", icon: "scan-text", family: "convert" },
  { slug: "extract-pages", title: "Extract pages", short: "Pick pages like 1-3,5 and save them as a new PDF.", icon: "scissors", family: "organise" },
  { slug: "delete-pages", title: "Delete pages", short: "Drop pages you do not need from a PDF.", icon: "trash", family: "organise" },
  { slug: "pdf-to-text", title: "PDF to Text", short: "Copy the text out of a PDF, with word and character counts.", icon: "file-text", family: "convert" },
  { slug: "sign-pdf", title: "Sign PDF", short: "Draw or type your signature and place it on any page.", icon: "pen", family: "organise" },
  { slug: "pdf-metadata", title: "PDF Metadata", short: "View and edit a PDF's title, author and keywords — or strip them.", icon: "info", family: "organise" },
  { slug: "stamp-pdf", title: "Stamp PDF", short: "Header, footer, date stamp, page numbers or Bates numbers.", icon: "stamp", family: "organise" },
  { slug: "pdf-to-png", title: "PDF to PNG / WebP", short: "Turn PDF pages into PNG or WebP images at the DPI you choose.", icon: "file-image", family: "image" },
  { slug: "page-size", title: "Page size & margins", short: "Resize pages to A4 or Letter, crop them, or add margins.", icon: "ruler", family: "organise" },
  { slug: "n-up-pdf", title: "N-up & Booklet", short: "Several pages per sheet, or fold a booklet.", icon: "layout-grid", family: "organise" },
  { slug: "odd-even-pages", title: "Odd / even pages", short: "Keep odd or even pages, or merge front & back scans.", icon: "layers", family: "organise" },
  { slug: "text-to-pdf", title: "Text to PDF", short: "Turn plain text or Markdown into a clean, paginated PDF.", icon: "file-down", family: "convert" },
  { slug: "redact-pdf", title: "Redact PDF", short: "Black out words or areas — flattened, so the text is truly gone.", icon: "eye-off", family: "organise" },
  { slug: "compare-pdfs", title: "Compare PDFs", short: "See what changed between two versions, page by page.", icon: "columns", family: "organise" },
  { slug: "annotate-pdf", title: "Annotate PDF", short: "Highlight, underline, draw and add notes — burned into the file.", icon: "pencil", family: "organise" },
  { slug: "pdf-viewer", title: "PDF Viewer", short: "Read a PDF in fullscreen with keyboard navigation.", icon: "book", family: "organise" },
  { slug: "pdf-inspector", title: "PDF Inspector", short: "Page count, paper sizes, fonts, version and metadata.", icon: "search", family: "organise" },
  { slug: "repair-pdf", title: "Repair PDF", short: "Fix a damaged PDF that will not open — rebuilds the file, same pages.", icon: "wrench", family: "organise" },
  { slug: "flatten-pdf", title: "Flatten PDF", short: "Turn every page into a plain image — forms, annotations and text layer gone.", icon: "layers", family: "organise" },
  { slug: "grayscale-pdf", title: "Grayscale PDF", short: "Turn a colour PDF black-and-white or grey for cheap printing, in your browser.", icon: "contrast", family: "organise" },
];
