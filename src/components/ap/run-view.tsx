import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronDown, History, Plus, RotateCw } from "lucide-react";
import { useEffect, useState } from "react";
import { InvoicePreview } from "@/components/ap/invoice-preview";
import { StageDetails } from "@/components/ap/stage-details";
import { Pill, STATUS_WORD, StageIcon, decisionTone } from "@/components/ap/status";
import { ReviewerActions } from "@/components/ap/reviewer-actions";
import { DecisionGuide } from "@/components/ap/decision-guide";
import { paymentStatus } from "@/lib/ap/rules";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useProcessInvoice } from "@/hooks/use-process-invoice";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { dateTime, seconds } from "@/lib/ap/format";
import { auditQuery } from "@/lib/ap/queries";
import type { StageStatus } from "@/lib/ap/types";
import { cn } from "@/lib/utils";

type Run = Tables<"invoice_runs">;
type Stage = Tables<"run_stages">;

/** Stages appear as they execute: listen for changes to this run and refetch. */
export function useRunRealtime(runId: string, live: boolean) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!live) return;
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: ["run", runId] });
      void queryClient.invalidateQueries({ queryKey: ["run-stages", runId] });
    };
    const channel = supabase
      .channel(`run-${runId}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "run_stages", filter: `run_id=eq.${runId}` },
        refresh,
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "invoice_runs", filter: `id=eq.${runId}` },
        refresh,
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient, runId, live]);
}

const TONE_CARD = {
  success: "border-success/30 bg-success-soft",
  warning: "border-warning/30 bg-warning-soft",
  danger: "border-danger/30 bg-danger-soft",
  info: "border-info/30 bg-info-soft",
  neutral: "border-border bg-muted",
} as const;
const TONE_TEXT = {
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
  info: "text-info",
  neutral: "text-foreground",
} as const;

function AuditTrail({ runId }: { runId: string }) {
  const [open, setOpen] = useState(false);
  const audit = useQuery({ ...auditQuery(runId), enabled: open });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="bg-background">
          <History className="size-4" />
          View audit trail
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Audit trail</DialogTitle>
          <DialogDescription>Every step taken on this invoice, in order.</DialogDescription>
        </DialogHeader>
        {audit.isPending ? (
          <div className="space-y-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : audit.isError ? (
          <p className="text-sm text-danger">The audit trail could not be loaded. Close and try again.</p>
        ) : audit.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing has been recorded for this run yet.</p>
        ) : (
          <ol className="space-y-4">
            {audit.data.map((entry) => (
              <li key={entry.id} className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3 text-sm">
                <time className="pt-0.5 text-xs text-muted-foreground tabular-nums">
                  {new Date(entry.at).toLocaleTimeString("en-US")}
                </time>
                <div className="min-w-0">
                  <p className="font-medium">
                    {entry.action} <span className="font-normal text-muted-foreground">· {entry.actor}</span>
                  </p>
                  {entry.detail ? <p className="text-muted-foreground">{entry.detail}</p> : null}
                </div>
              </li>
            ))}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}

function DecisionCard({ run }: { run: Run }) {
  const failed = run.status === "failed";
  const payment = paymentStatus(run.decision, run.approved_amount, run.invoice_total);
  const tone = failed ? "danger" : decisionTone(run.decision);
  return (
    <section
      aria-label="Decision"
      className={cn("rounded-xl border p-6 md:p-7", TONE_CARD[tone])}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          <p className={cn("text-xs font-semibold tracking-wide uppercase", TONE_TEXT[tone])}>Decision</p>
          <h2 className={cn("mt-1 text-2xl font-semibold tracking-tight md:text-3xl", TONE_TEXT[tone])}>
            {failed ? "Could not process" : run.decision_label}
          </h2>
        </div>
        {failed ? null : (
          <div className="text-right">
            <p className="text-xs font-medium text-muted-foreground">{payment.label}</p>
            <p className="text-2xl font-semibold tracking-tight tabular-nums md:text-3xl">{payment.amount}</p>
            {payment.sub ? <p className="text-sm text-muted-foreground">{payment.sub}</p> : null}
          </div>
        )}
      </div>

      <p className="mt-5 max-w-3xl text-[15px] leading-relaxed text-foreground">{run.reasoning}</p>

      <dl className="mt-6 grid gap-x-8 gap-y-4 border-t border-foreground/10 pt-5 text-sm sm:grid-cols-2">
        <div className="min-w-0 sm:col-span-2">
          <dt className="text-xs font-medium text-muted-foreground">Next action</dt>
          <dd className="mt-1 font-medium">{run.next_action}</dd>
        </div>
        {failed ? null : (
          <div>
            <dt className="text-xs font-medium text-muted-foreground">Assigned queue</dt>
            <dd className="mt-1 font-medium">{run.assigned_queue === "None" ? "None — no one needs to act" : run.assigned_queue}</dd>
          </div>
        )}
        <div>
          <dt className="text-xs font-medium text-muted-foreground">Processing time</dt>
          <dd className="mt-1 font-medium tabular-nums">{seconds(run.processing_ms)}</dd>
        </div>
      </dl>

      <div className="mt-6 flex flex-wrap gap-3">
        <AuditTrail runId={run.id} />
        <Button asChild>
          <Link to="/">
            <Plus className="size-4" />
            Process another
          </Link>
        </Button>
      </div>
    </section>
  );
}

function StageRow({ stage, last }: { stage: Stage; last: boolean }) {
  const [open, setOpen] = useState(false);
  const status = stage.status as StageStatus;
  const expandable = status !== "pending" && status !== "running";
  const panelId = `stage-${stage.stage_no}-details`;
  return (
    <li className="relative flex gap-4">
      {last ? null : <span aria-hidden="true" className="absolute top-9 bottom-0 left-4 w-px bg-border" />}
      <StageIcon status={status} />
      <div className={cn("min-w-0 flex-1", last ? "pb-1" : "pb-6")}>
        <button
          type="button"
          disabled={!expandable}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
          className="group flex w-full items-start gap-3 rounded-md text-left outline-hidden focus-visible:ring-3 focus-visible:ring-ring/40 disabled:cursor-default"
        >
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className={cn("text-[15px] font-semibold", status === "pending" && "text-muted-foreground")}>
                {stage.stage_no}. {stage.stage_name}
              </span>
              {status === "pending" ? null : (
                <Pill tone={status === "passed" ? "success" : status === "warning" ? "warning" : status === "failed" ? "danger" : "neutral"}>
                  {STATUS_WORD[status]}
                </Pill>
              )}
            </span>
            <span className="mt-1 block text-sm text-muted-foreground">
              {status === "running" ? "Working…" : status === "pending" ? "Waiting for the steps above" : stage.summary}
            </span>
          </span>
          {expandable ? (
            <ChevronDown className={cn("mt-1 size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
          ) : null}
        </button>
        {open && expandable ? (
          <div id={panelId} className="mt-4 rounded-lg border border-border bg-card p-4">
            <StageDetails stageNo={stage.stage_no} details={stage.details} />
          </div>
        ) : null}
      </div>
    </li>
  );
}

export function RunView({ run, stages }: { run: Run; stages: Stage[] }) {
  const { continueRun } = useProcessInvoice();
  const processing = run.status === "processing";
  const [stalled, setStalled] = useState(false);
  const [resuming, setResuming] = useState(false);

  // A run whose browser tab was closed mid-way can be picked up again.
  useEffect(() => {
    if (!processing) {
      setStalled(false);
      return;
    }
    const check = () => {
      const waiting = stages.some((s) => (s.stage_no === 3 || s.stage_no === 4) && s.status === "pending");
      const idle = !stages.some((s) => s.status === "running");
      setStalled(waiting && idle && Date.now() - Date.parse(run.created_at) > 45_000);
    };
    check();
    const timer = window.setInterval(check, 5000);
    return () => window.clearInterval(timer);
  }, [processing, stages, run.created_at]);

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <section aria-label="Invoice preview" className="min-w-0 lg:sticky lg:top-8 lg:self-start">
        <div className="rounded-xl border border-border bg-muted p-3">
          <div className="lg:max-h-[calc(100vh-9rem)] lg:overflow-y-auto">
            <Dialog>
              <DialogTrigger asChild><button type="button" aria-label="Open invoice full size" className="block w-full cursor-zoom-in rounded-md text-left focus-visible:ring-3 focus-visible:ring-ring"><InvoicePreview path={run.file_path} fileName={run.file_name} /></button></DialogTrigger>
              <DialogContent className="max-h-[94vh] w-[95vw] max-w-5xl overflow-y-auto"><DialogHeader><DialogTitle>Invoice original</DialogTitle><DialogDescription>{run.file_name}</DialogDescription></DialogHeader><InvoicePreview path={run.file_path} fileName={run.file_name} /></DialogContent>
            </Dialog>
          </div>
        </div>
        <p className="mt-3 truncate text-xs text-muted-foreground" suppressHydrationWarning>
          {run.file_name} · received {dateTime(run.created_at)}
        </p>
      </section>

      <div className="min-w-0 space-y-8">
        {processing ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted px-5 py-4">
            <div>
              <p className="text-sm font-semibold">Processing invoice…</p>
              <p className="text-sm text-muted-foreground">Each step appears below as it finishes.</p>
            </div>
            {stalled ? (
              <Button
                variant="outline"
                disabled={resuming}
                onClick={async () => {
                  setResuming(true);
                  await continueRun(run.id, "");
                  setResuming(false);
                }}
              >
                <RotateCw className={cn("size-4", resuming && "animate-spin")} />
                Resume
              </Button>
            ) : null}
          </div>
        ) : (
          <div className="space-y-4"><DecisionCard run={run} /><ReviewerActions run={run} /></div>
        )}

        <DecisionGuide />
        <section aria-label="Processing steps">
          <h2 className="mb-5 text-sm font-semibold tracking-wide text-muted-foreground uppercase">How this was checked</h2>
          <ol>
            {stages.map((stage, i) => (
              <StageRow key={stage.id} stage={stage} last={i === stages.length - 1} />
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
