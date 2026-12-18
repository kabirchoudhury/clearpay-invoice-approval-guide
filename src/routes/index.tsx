import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { FileText, Loader2, Play, UploadCloud } from "lucide-react";
import { useRef, useState } from "react";
import { Page, PageHeader } from "@/components/ap/app-shell";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useProcessInvoice } from "@/hooks/use-process-invoice";
import { getSampleInvoices } from "@/lib/ap/runs.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Process Invoice — ClearPay AP" },
      {
        name: "description",
        content:
          "Upload a supplier invoice and watch ClearPay AP read it, match it to the vendor and purchase order, check for duplicates and reach a decision.",
      },
      { property: "og:title", content: "Process Invoice — ClearPay AP" },
      {
        property: "og:description",
        content: "From PDF to a decision you can defend, in eight visible steps.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProcessInvoice,
});

function ProcessInvoice() {
  const { process, busy } = useProcessInvoice();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const loadSamples = useServerFn(getSampleInvoices);
  const samples = useQuery({ queryKey: ["sample-invoices"], queryFn: () => loadSamples() });

  const take = (files: FileList | null) => {
    const file = files?.[0];
    if (file && !busy) void process({ kind: "upload", file });
  };

  return (
    <Page>
      <PageHeader
        title="Process Invoice"
        description="Upload an invoice or pick one from the inbox. Each one is read, matched and checked in eight steps you can follow live."
      />

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          take(e.dataTransfer.files);
        }}
        className={cn(
          "flex flex-col items-center rounded-xl border-2 border-dashed px-6 py-14 text-center transition-colors",
          dragging ? "border-primary bg-accent" : "border-border bg-muted/50",
        )}
      >
        <span className="flex size-12 items-center justify-center rounded-full bg-accent text-primary">
          {busy ? <Loader2 className="size-6 animate-spin" /> : <UploadCloud className="size-6" />}
        </span>
        <h2 className="mt-4 text-lg font-semibold">
          {busy ? `Starting ${busy}…` : "Drag and drop an invoice here"}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">PDF, PNG or JPG, up to 10 MB</p>
        <input
          ref={input}
          type="file"
          accept="application/pdf,image/png,image/jpeg,.pdf,.png,.jpg,.jpeg"
          className="sr-only"
          aria-label="Choose an invoice file"
          onChange={(e) => {
            take(e.target.files);
            e.target.value = "";
          }}
        />
        <Button className="mt-5" disabled={busy !== null} onClick={() => input.current?.click()}>
          Choose file
        </Button>
      </div>

      <section aria-labelledby="inbox-heading">
        <div className="mb-3">
          <h2 id="inbox-heading" className="text-lg font-semibold">Inbox</h2>
          <p className="text-sm text-muted-foreground">Sample invoices waiting to be processed. Run any of them with one click.</p>
        </div>
        {samples.isPending ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : samples.isError ? (
          <div className="rounded-lg border border-border px-5 py-8 text-center">
            <p className="text-sm font-medium">The inbox could not be loaded</p>
            <Button variant="outline" className="mt-3" onClick={() => void samples.refetch()}>
              Try again
            </Button>
          </div>
        ) : samples.data.length === 0 ? (
          <p className="rounded-lg border border-border px-5 py-8 text-center text-sm text-muted-foreground">
            The inbox is empty. Upload an invoice above to get started.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {samples.data.map((s) => (
              <li key={s.path} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
                <FileText className="size-5 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{s.name}</p>
                  <p className="text-xs text-muted-foreground">{Math.max(1, Math.round(s.size / 1024))} KB</p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy !== null}
                  aria-label={`Run ${s.name}`}
                  onClick={() => void process({ kind: "sample", name: s.name, path: s.path })}
                >
                  {busy === s.name ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
                  Run
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Page>
  );
}
