import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileWarning } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { openPdf } from "@/lib/ap/pdf-browser";
import { getInvoiceFileUrl } from "@/lib/ap/runs.functions";

/** Renders the stored invoice: PDF pages drawn to canvases, images shown as-is. */
export function InvoicePreview({ path, fileName }: { path: string; fileName: string }) {
  const getUrl = useServerFn(getInvoiceFileUrl);
  const isPdf = /\.pdf$/i.test(path);
  const file = useQuery({
    queryKey: ["invoice-file", path],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { url } = await getUrl({ data: { path } });
      if (!isPdf) return { url, bytes: null };
      const response = await fetch(url);
      if (!response.ok) throw new Error("The invoice file could not be loaded.");
      return { url, bytes: await response.arrayBuffer() };
    },
  });

  const holder = useRef<HTMLDivElement>(null);
  const [renderError, setRenderError] = useState(false);
  const [pages, setPages] = useState(0);
  const bytes = file.data?.bytes ?? null;

  useEffect(() => {
    const el = holder.current;
    if (!bytes || !el) return;
    let cancelled = false;
    setRenderError(false);
    (async () => {
      const pdf = await openPdf(bytes);
      const width = el.clientWidth || 480;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const canvases: HTMLCanvasElement[] = [];
      for (let i = 1; i <= Math.min(pdf.numPages, 10); i += 1) {
        const page = await pdf.getPage(i);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: (width / base.width) * ratio });
        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        canvas.className = "block w-full rounded-sm bg-white shadow-xs ring-1 ring-border";
        canvas.setAttribute("role", "img");
        canvas.setAttribute("aria-label", `${fileName}, page ${i}`);
        await page.render({ canvas, viewport }).promise;
        canvases.push(canvas);
      }
      const total = pdf.numPages;
      void pdf.loadingTask.destroy();
      if (cancelled) return;
      el.replaceChildren(...canvases);
      setPages(total);
    })().catch((error: unknown) => {
      console.error(error);
      if (!cancelled) setRenderError(true);
    });
    return () => {
      cancelled = true;
    };
  }, [bytes, fileName]);

  if (file.isError || renderError) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-6 py-16 text-center">
        <FileWarning className="size-6 text-muted-foreground" />
        <p className="text-sm font-medium">The invoice preview could not be shown</p>
        <p className="text-sm text-muted-foreground">The checks on the right are not affected.</p>
      </div>
    );
  }

  return (
    <div>
      {file.isPending ? <Skeleton className="aspect-[8.5/11] w-full" /> : null}
      {file.data && !isPdf ? (
        <img
          src={file.data.url}
          alt={fileName}
          className="block w-full rounded-sm bg-white shadow-xs ring-1 ring-border"
        />
      ) : null}
      {isPdf && file.data ? (
        <>
          {pages === 0 ? <Skeleton className="aspect-[8.5/11] w-full" /> : null}
          <div ref={holder} className="space-y-3" />
        </>
      ) : null}
    </div>
  );
}
