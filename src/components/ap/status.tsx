import { AlertTriangle, Check, Circle, Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { StageStatus } from "@/lib/ap/types";

type Tone = "success" | "warning" | "danger" | "info" | "neutral";

const TONE: Record<Tone, string> = {
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  info: "bg-info-soft text-info",
  neutral: "bg-muted text-muted-foreground",
};

export function Pill({
  tone,
  children,
  className,
}: {
  tone: Tone;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function decisionTone(decision: string | null | undefined): Tone {
  if (!decision) return "neutral";
  if (decision === "AUTO_APPROVE") return "success";
  if (decision === "APPROVE_SHORT_PAY") return "warning";
  if (decision.startsWith("HOLD")) return "danger";
  return "info";
}

export function DecisionBadge({
  decision,
  label,
  status,
}: {
  decision: string | null;
  label: string | null;
  status: string;
}) {
  if (status === "processing") return <Pill tone="neutral">Processing…</Pill>;
  if (status === "failed") return <Pill tone="danger">Could not process</Pill>;
  return <Pill tone={decisionTone(decision)}>{label ?? "—"}</Pill>;
}

/** Green at 0.90 and above, amber from 0.70, red below. */
export function ConfidenceChip({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined) return <span className="text-muted-foreground">—</span>;
  const tone: Tone = value >= 0.9 ? "success" : value >= 0.7 ? "warning" : "danger";
  return <Pill tone={tone}>{value.toFixed(2)}</Pill>;
}

export function ResultPill({ result }: { result: string }) {
  if (result === "pass" || result === "match") return <Pill tone="success"><Check className="size-3" />Pass</Pill>;
  if (result === "warning") return <Pill tone="warning"><AlertTriangle className="size-3" />Warning</Pill>;
  if (result === "warn") return <Pill tone="warning"><AlertTriangle className="size-3" />Short-pay</Pill>;
  if (result === "fail" || result === "mismatch") return <Pill tone="danger"><X className="size-3" />Fail</Pill>;
  return <Pill tone="neutral">Info</Pill>;
}

export function StageIcon({ status }: { status: StageStatus }) {
  const base = "flex size-8 shrink-0 items-center justify-center rounded-full border";
  if (status === "running") {
    return (
      <span className={cn(base, "border-primary/30 bg-accent text-primary")}>
        <Loader2 className="size-4 animate-spin" />
      </span>
    );
  }
  if (status === "passed") {
    return (
      <span className={cn(base, "border-transparent bg-success-soft text-success")}>
        <Check className="size-4" strokeWidth={2.5} />
      </span>
    );
  }
  if (status === "warning") {
    return (
      <span className={cn(base, "border-transparent bg-warning-soft text-warning")}>
        <AlertTriangle className="size-4" />
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className={cn(base, "border-transparent bg-danger-soft text-danger")}>
        <X className="size-4" strokeWidth={2.5} />
      </span>
    );
  }
  return (
    <span className={cn(base, "border-border bg-background text-muted-foreground/50")}>
      <Circle className="size-2.5 fill-current" />
    </span>
  );
}

export const STATUS_WORD: Record<StageStatus, string> = {
  pending: "Waiting",
  running: "Running",
  passed: "Passed",
  warning: "Warning",
  failed: "Failed",
};
