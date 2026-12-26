import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Page, PageHeader } from "@/components/ap/app-shell";
import { EmptyRuns, RunsTable } from "@/components/ap/runs-table";
import { decisionTone } from "@/components/ap/status";
import { money, percent, seconds } from "@/lib/ap/format";
import { dashboardSummaryQuery, recentRunsQuery } from "@/lib/ap/queries";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/dashboard")({
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(recentRunsQuery),
      context.queryClient.ensureQueryData(dashboardSummaryQuery),
    ]),
  head: () => ({
    meta: [
      { title: "Dashboard — ClearPay AP" },
      { name: "description", content: "The most recent invoices processed by ClearPay AP and their decisions." },
      { property: "og:title", content: "Dashboard — ClearPay AP" },
      { property: "og:description", content: "Recent invoice runs and the decision reached on each." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Dashboard,
  errorComponent: () => (
    <Page>
      <PageHeader title="Dashboard" description="The runs could not be loaded. Refresh the page to try again." />
    </Page>
  ),
  notFoundComponent: () => null,
});

/** Decision codes in priority order, with the plain-English name shown on the chart. */
const DECISIONS: { code: string; label: string }[] = [
  { code: "AUTO_APPROVE", label: "Auto-approved" },
  { code: "APPROVE_SHORT_PAY", label: "Approved with short-pay" },
  { code: "ROUTE_CONTROLLER", label: "Controller approval" },
  { code: "ROUTE_SPECIALIST", label: "Specialist review" },
  { code: "HOLD_VENDOR_VERIFICATION", label: "Hold – vendor verification" },
  { code: "HOLD_DUPLICATE", label: "Hold – possible duplicate" },
];

const BAR: Record<string, string> = {
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  info: "bg-info",
  neutral: "bg-muted-foreground",
};

function Dashboard() {
  const { data: runs } = useSuspenseQuery(recentRunsQuery);
  const { data: summary } = useSuspenseQuery(dashboardSummaryQuery);
  const k = summary.kpis;
  const processed = k.processed ?? 0;
  const stp = processed > 0 ? (k.auto_approved ?? 0) / processed : null;

  const counts = new Map<string, number>(
    summary.decisions.map((d): [string, number] => [d.decision ?? "", d.runs ?? 0]),
  );
  const rows = DECISIONS.map((d) => ({ ...d, runs: counts.get(d.code) ?? 0 }));
  const maxRuns = Math.max(1, ...rows.map((r) => r.runs));

  return (
    <Page>
      <PageHeader
        title="Dashboard"
        description="How invoices are moving through ClearPay, and the 50 most recent decisions. Open one to replay how it was checked."
      />

      <section aria-label="Key figures" className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Invoices processed" value={String(processed)} />
        <Kpi label="Straight-through rate" value={percent(stp)} hint="Paid with no one touching them" tone="success" />
        <Kpi label="Value processed" value={money(k.value_processed)} />
        <Kpi
          label="Value held"
          value={money(k.value_held)}
          hint="Duplicate and fraud exposure stopped"
          tone="danger"
        />
        <Kpi label="Avg. processing time" value={seconds(k.avg_processing_ms)} />
        <Kpi
          label="Open exceptions"
          value={String(k.open_exceptions ?? 0)}
          hint="Waiting in a review queue"
          tone={(k.open_exceptions ?? 0) > 0 ? "warning" : undefined}
        />
      </section>

      {processed > 0 ? (
        <section aria-label="Decisions by type" className="rounded-lg border border-border p-5">
          <h2 className="text-sm font-semibold">Decisions by type</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Every completed invoice, by the decision the rules reached.
          </p>
          <ul className="mt-4 space-y-2.5">
            {rows.map((r) => (
              <li key={r.code} className="grid grid-cols-[12rem_minmax(0,1fr)_2.5rem] items-center gap-3 text-sm">
                <span className="truncate text-muted-foreground">{r.label}</span>
                <span className="h-2.5 overflow-hidden rounded-full bg-muted">
                  <span
                    className={cn("block h-full rounded-full", BAR[decisionTone(r.code)])}
                    style={{ width: `${(r.runs / maxRuns) * 100}%` }}
                  />
                </span>
                <span className="text-right font-medium tabular-nums">{r.runs}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {runs.length === 0 ? (
        <EmptyRuns title="No invoices processed yet" text="Runs appear here as soon as the first invoice is processed." />
      ) : (
        <section aria-label="Recent invoices" className="space-y-3">
          <h2 className="text-sm font-semibold">Recent invoices</h2>
          <RunsTable runs={runs} />
        </section>
      )}
    </Page>
  );
}

function Kpi({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "success" | "warning" | "danger";
}) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
      <p
        className={cn(
          "mt-1.5 text-2xl font-semibold tabular-nums",
          tone === "success" && "text-success",
          tone === "warning" && "text-warning",
          tone === "danger" && "text-danger",
        )}
      >
        {value}
      </p>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
