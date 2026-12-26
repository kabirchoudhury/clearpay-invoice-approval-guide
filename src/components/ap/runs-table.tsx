import { Link } from "@tanstack/react-router";
import { DecisionBadge } from "@/components/ap/status";
import { dateTime, money } from "@/lib/ap/format";

export interface RunRow {
  id: string;
  created_at: string;
  file_name: string;
  status: string;
  decision: string | null;
  decision_label: string | null;
  assigned_queue: string | null;
  vendor_id: string | null;
  invoice_number: string | null;
  po_number: string | null;
  invoice_total: number | null;
  approved_amount: number | null;
  confidence_overall: number | null;
}

const TH = "px-3 py-2.5 text-left text-xs font-medium tracking-wide text-muted-foreground uppercase";

export function RunsTable({ runs }: { runs: RunRow[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-[700px] border-collapse text-sm">
        <thead className="bg-muted">
          <tr>
            <th className={TH}>Received</th>
            <th className={TH}>Invoice / PO</th>
            <th className={TH}>Vendor</th>
            <th className={`${TH} text-right`}>Total</th>
            <th className={TH}>Decision</th>
            <th className={TH}>Queue</th>
            <th className={`${TH} text-right`}>Conf.</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr key={r.id} className="border-t border-border transition-colors hover:bg-muted/60">
              <td className="px-3 py-3 whitespace-nowrap text-muted-foreground" suppressHydrationWarning>
                {dateTime(r.created_at)}
              </td>
              <td className="px-3 py-3">
                <Link
                  to="/runs/$runId"
                  params={{ runId: r.id }}
                  className="font-medium text-primary underline-offset-4 hover:underline"
                >
                  {r.invoice_number ?? r.file_name}
                </Link>
                <span className="block text-xs text-muted-foreground tabular-nums">
                  {r.po_number ? `PO ${r.po_number}` : "No PO"}
                </span>
              </td>
              <td className="px-3 py-3 whitespace-nowrap">{r.vendor_id ?? "—"}</td>
              <td className="px-3 py-3 text-right font-medium tabular-nums">{money(r.invoice_total)}</td>
              <td className="px-3 py-3">
                <DecisionBadge decision={r.decision} label={r.decision_label} status={r.status} />
              </td>
              <td className="px-3 py-3">{r.assigned_queue ?? "—"}</td>
              <td className="px-3 py-3 text-right tabular-nums">
                {r.confidence_overall === null ? "—" : Number(r.confidence_overall).toFixed(2)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function EmptyRuns({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-lg border border-dashed border-border px-6 py-14 text-center">
      <p className="text-sm font-semibold">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{text}</p>
      <Link
        to="/"
        className="mt-4 inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
      >
        Process an invoice
      </Link>
    </div>
  );
}
