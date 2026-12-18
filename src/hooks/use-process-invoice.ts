import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { inspectPdf, toBase64 } from "@/lib/ap/pdf-browser";
import {
  evaluateInvoice,
  extractInvoice,
  getInvoiceFileUrl,
  startInvoiceRun,
} from "@/lib/ap/runs.functions";

const MAX_BYTES = 10 * 1024 * 1024;
type Mime = "application/pdf" | "image/png" | "image/jpeg";

function mimeOf(name: string, type: string): Mime | null {
  if (type === "application/pdf" || /\.pdf$/i.test(name)) return "application/pdf";
  if (type === "image/png" || /\.png$/i.test(name)) return "image/png";
  if (type === "image/jpeg" || /\.jpe?g$/i.test(name)) return "image/jpeg";
  return null;
}

export type InvoiceSource =
  | { kind: "upload"; file: File }
  | { kind: "sample"; name: string; path: string };

/** Intake in the browser, then the read and rule checks on the server while the run page watches. */
export function useProcessInvoice() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const start = useServerFn(startInvoiceRun);
  const extract = useServerFn(extractInvoice);
  const evaluate = useServerFn(evaluateInvoice);
  const fileUrl = useServerFn(getInvoiceFileUrl);
  const [busy, setBusy] = useState<string | null>(null);

  const continueRun = useCallback(
    async (runId: string, textLayer: string) => {
      try {
        await extract({ data: { runId, textLayer } });
        await evaluate({ data: { runId } });
      } catch (error) {
        console.error(error);
        toast.error("Processing was interrupted. Open the run and choose Resume.");
      } finally {
        void queryClient.invalidateQueries({ queryKey: ["run", runId] });
        void queryClient.invalidateQueries({ queryKey: ["run-stages", runId] });
        void queryClient.invalidateQueries({ queryKey: ["runs"] });
      }
    },
    [extract, evaluate, queryClient],
  );

  const process = useCallback(
    async (source: InvoiceSource) => {
      const name = source.kind === "upload" ? source.file.name : source.name;
      const mime = mimeOf(name, source.kind === "upload" ? source.file.type : "");
      if (!mime) {
        toast.error("Only PDF, PNG and JPG invoices can be processed.");
        return;
      }
      if (source.kind === "upload" && source.file.size > MAX_BYTES) {
        toast.error("This file is larger than 10 MB. Upload a smaller copy.");
        return;
      }
      setBusy(name);
      try {
        let bytes: ArrayBuffer;
        if (source.kind === "upload") {
          bytes = await source.file.arrayBuffer();
        } else {
          const { url } = await fileUrl({ data: { path: source.path } });
          const response = await fetch(url);
          if (!response.ok) throw new Error("The sample invoice could not be opened.");
          bytes = await response.arrayBuffer();
        }
        const info =
          mime === "application/pdf"
            ? await inspectPdf(bytes)
            : { pages: 1, textChars: 0, text: "" };
        const { runId } = await start({
          data: {
            fileName: name,
            mime,
            pages: info.pages,
            textChars: info.textChars,
            ...(source.kind === "upload"
              ? { fileBase64: toBase64(bytes) }
              : { samplePath: source.path }),
          },
        });
        void continueRun(runId, info.text);
        await navigate({ to: "/runs/$runId", params: { runId } });
      } catch (error) {
        console.error(error);
        toast.error(
          error instanceof Error && /password|Invalid PDF/i.test(error.message)
            ? "This PDF could not be opened. Check that it is not damaged or password-protected."
            : "The invoice could not be started. Please try again.",
        );
      } finally {
        setBusy(null);
      }
    },
    [continueRun, fileUrl, navigate, start],
  );

  return { process, continueRun, busy };
}
