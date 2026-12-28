// Browser-only PDF helpers. pdf.js is loaded on demand so it never runs during server rendering.
// We load pdf.js's "legacy" build: the standard build of pdf.js 6 relies on very new browser
// features (Uint8Array.toHex, Map.getOrInsertComputed, Math.sumPrecise) and fails on browsers
// that are even a few months old with "a.toHex is not a function". The legacy build carries
// its own polyfills for the page script and the worker, so it reads the same PDFs everywhere.
import type { PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";

export async function openPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const worker = await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  // pdf.js takes ownership of the buffer, so hand it a copy.
  return pdfjs.getDocument({ data: data.slice(0) }).promise;
}

/** Document triage input: page count and how much real text page 1 carries. */
export async function inspectPdf(
  data: ArrayBuffer,
): Promise<{ pages: number; textChars: number; text: string }> {
  const pdf = await openPdf(data);
  try {
    let text = "";
    let firstPageChars = 0;
    const pages = Math.min(pdf.numPages, 5);
    for (let i = 1; i <= pages; i += 1) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const pageText = content.items
        .map((item) => ("str" in item ? item.str : ""))
        .filter((s) => s.trim() !== "")
        .join("\n");
      if (i === 1) firstPageChars = pageText.replace(/\s/g, "").length;
      text += `${pageText}\n`;
    }
    return { pages: pdf.numPages, textChars: firstPageChars, text: text.slice(0, 30_000) };
  } finally {
    void pdf.loadingTask.destroy();
  }
}

export function toBase64(data: ArrayBuffer): string {
  const bytes = new Uint8Array(data);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
