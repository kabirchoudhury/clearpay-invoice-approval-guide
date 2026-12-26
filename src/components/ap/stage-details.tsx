import type { ReactNode } from "react";
import { Check, Maximize2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ConfidenceChip, Pill, ResultPill } from "@/components/ap/status";
import { dateTime, money, shortDate } from "@/lib/ap/format";
import { DECISION_PRIORITY } from "@/lib/ap/rules";
import type {
  ControlsResult,
  DuplicateResult,
  ExtractedAnomaly,
  ExtractedLine,
  Flag,
  PoResult,
  VendorResult,
} from "@/lib/ap/types";
import { cn } from "@/lib/utils";

function Th({ children, right }: { children: ReactNode; right?: boolean }) {
  return (
    <th
      className={cn(
        "px-3 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase",
        right ? "text-right" : "text-left",
      )}
    >
      {children}
    </th>
  );
}
function Td({ children, right, className }: { children: ReactNode; right?: boolean; className?: string }) {
  return (
    <td className={cn("px-3 py-2.5 align-top text-sm", right && "text-right tabular-nums", className)}>
      {children}
    </td>
  );
}
const TABLE_CLASS =
  "w-full border-collapse [&_tbody_tr]:border-t [&_tbody_tr]:border-border [&_thead]:bg-muted";

/** A check table that fits its column, with an "Expand" button that opens it full width. */
function TableWrap({ children, title = "Details" }: { children: ReactNode; title?: string }) {
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-md border border-border">
        <table className={cn(TABLE_CLASS, "min-w-[640px]")}>{children}</table>
      </div>
      <Dialog>
        <DialogTrigger asChild>
          <Button type="button" variant="ghost" size="sm" className="h-7 gap-1.5 px-2 text-xs text-muted-foreground">
            <Maximize2 className="size-3.5" />
            Expand table
          </Button>
        </DialogTrigger>
        <DialogContent className="max-h-[90vh] w-[96vw] max-w-7xl overflow-y-auto sm:max-w-7xl">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>The same check, shown full width.</DialogDescription>
          </DialogHeader>
          <div className="overflow-x-auto rounded-md border border-border">
            <table className={TABLE_CLASS}>{children}</table>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
function Label({ children }: { children: ReactNode }) {
  return <h4 className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{children}</h4>;
}
function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="min-w-0 break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

const SEVERITY_TONE = { low: "neutral", medium: "warning", high: "danger" } as const;

interface ExtractionDetails {
  fields: { label: string; value: string | null; confidence: number | null; snippet: string | null }[];
  line_items: ExtractedLine[];
  anomalies: ExtractedAnomaly[];
  document_issues?: string[];
}

function ExtractionDetail({ d }: { d: ExtractionDetails }) {
  return (
    <div className="space-y-5">
      <div>
        <Label>Fields read</Label>
        <TableWrap title="Fields read">
          <thead>
            <tr><Th>Field</Th><Th>Value</Th><Th>Text on the invoice</Th><Th right>Confidence</Th></tr>
          </thead>
          <tbody>
            {d.fields.map((f) => (
              <tr key={f.label}>
                <Td className="text-muted-foreground">{f.label}</Td>
                <Td className="font-medium">{f.value ?? <span className="font-normal text-muted-foreground">Not on the invoice</span>}</Td>
                <Td className="font-mono text-xs text-muted-foreground">{f.snippet ?? ""}</Td>
                <Td right>{f.confidence === null ? "" : <ConfidenceChip value={f.confidence} />}</Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      </div>
      <div>
        <Label>Line items</Label>
        <TableWrap title="Line items">
          <thead>
            <tr><Th>Description</Th><Th>Charge type</Th><Th right>Qty</Th><Th right>Rate</Th><Th right>Amount</Th><Th right>Confidence</Th></tr>
          </thead>
          <tbody>
            {d.line_items.map((l, i) => (
              <tr key={`${l.description}-${i}`}>
                <Td>{l.description}</Td>
                <Td><Pill tone="neutral">{l.charge_type.replace(/_/g, " ")}</Pill></Td>
                <Td right>{l.qty ?? "—"} {l.uom ?? ""}</Td>
                <Td right>{money(l.unit_price)}</Td>
                <Td right className="font-medium">{money(l.amount)}</Td>
                <Td right><ConfidenceChip value={l.confidence} /></Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      </div>
      <div>
        <Label>Anomalies</Label>
        {d.anomalies.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing unusual on the document.</p>
        ) : (
          <ul className="space-y-2">
            {d.anomalies.map((a, i) => (
              <li key={`${a.type}-${i}`} className="flex flex-wrap items-start gap-2 text-sm">
                <Pill tone={SEVERITY_TONE[a.severity]}>{a.severity}</Pill>
                <span className="font-medium">{a.type.replace(/_/g, " ").toLowerCase()}</span>
                <span className="min-w-0 basis-full text-muted-foreground sm:basis-auto sm:flex-1">{a.description}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function VendorDetail({ d }: { d: VendorResult["details"] }) {
  return (
    <div className="space-y-5">
      <div>
        <Label>Vendor records considered</Label>
        {d.candidates.length === 0 ? (
          <p className="text-sm text-muted-foreground">No vendor record matched "{d.extracted_name}".</p>
        ) : (
          <TableWrap title="Vendor records considered">
            <thead><tr><Th>Record</Th><Th>Branch</Th><Th>Status</Th><Th>Matched on</Th><Th>Outcome</Th></tr></thead>
            <tbody>
              {d.candidates.map((c) => (
                <tr key={c.vendor_id} className={c.chosen ? "bg-accent/50" : undefined}>
                  <Td><span className="font-medium">{c.vendor_id}</span><br /><span className="text-muted-foreground">{c.vendor_name}</span></Td>
                  <Td>{c.branch ?? "—"}</Td>
                  <Td><Pill tone={c.status === "Active" ? "success" : "danger"}>{c.status ?? "Unknown"}</Pill></Td>
                  <Td className="text-muted-foreground">{c.matched_on.join(", ") || "—"}</Td>
                  <Td>{c.note}</Td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </div>
      <div>
        <Label>Why this record</Label>
        <p className="text-sm">{d.why}</p>
      </div>
      <div>
        <Label>Remit-to bank vs vendor master</Label>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <span>On the invoice: <span className="font-medium">{d.bank.invoice_last4 ? `****${d.bank.invoice_last4}` : "not shown"}</span></span>
          <span>On file: <span className="font-medium">{d.bank.master_bank ?? "—"}</span></span>
          {d.bank.result === "not_checked" ? <Pill tone="neutral">Not compared</Pill> : <ResultPill result={d.bank.result} />}
        </div>
      </div>
    </div>
  );
}

function PoDetail({ d }: { d: PoResult["details"] }) {
  return (
    <div className="space-y-5">
      {d.po ? (
        <Facts
          rows={[
            ["Purchase order", `${d.po.po_number} — ${d.po.description ?? ""}`],
            ["PO total", money(d.po.po_total)],
            ["Already billed", money(d.po.invoiced_to_date)],
            ["Remaining balance", money(d.po.remaining_balance)],
          ]}
        />
      ) : null}
      {d.rows.length > 0 ? (
        <div>
          <Label>Line-by-line match</Label>
          <TableWrap title="Line-by-line match">
            <thead><tr><Th>Invoice line</Th><Th right>Invoice</Th><Th>PO / contract</Th><Th right>Expected</Th><Th right>Variance</Th><Th>Rule</Th><Th right>Result</Th></tr></thead>
            <tbody>
              {d.rows.map((r, i) => (
                <tr key={`${r.invoice_description}-${i}`}>
                  <Td>{r.bundled ? <ul className="space-y-1">{r.bundled.map((l, n) => <li key={n}>{l.description} <span className="text-muted-foreground">{money(l.amount)}</span></li>)}</ul> : r.invoice_description}</Td>
                  <Td right className="font-medium">{money(r.invoice_amount)}</Td>
                  <Td className="text-muted-foreground">{r.po_description ?? "Not on PO"}</Td>
                  <Td right>{money(r.po_amount)}</Td>
                  <Td right>{r.variance === null ? "—" : `${r.variance > 0 ? "+" : ""}${money(r.variance)}`}</Td>
                  <Td><span className="block">{r.rule}</span><span className="block text-xs text-muted-foreground">{r.note}</span></Td>
                  <Td right><ResultPill result={r.result} /></Td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </div>
      ) : null}
      {d.balance.result !== "not_checked" ? (
        <div>
          <Label>PO remaining balance</Label>
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <ResultPill result={d.fully_invoiced ? "warning" : d.balance.result} />
            <span>{d.balance.note}</span>
          </p>
        </div>
      ) : null}
      {d.short_pay_amount > 0 ? (
        <p className="rounded-md bg-warning-soft px-3 py-2 text-sm text-warning">
          Short-pay amount: <span className="font-semibold">{money(d.short_pay_amount)}</span> billed above the contract allowance.
        </p>
      ) : null}
    </div>
  );
}

function DuplicateDetail({ d }: { d: DuplicateResult["details"] }) {
  const all = [...d.matches, ...d.same_number_other_vendor];
  return (
    <div className="space-y-5">
      <Facts
        rows={[
          ["Number compared as", d.normalized_number ?? "—"],
          ["Vendor records searched", d.vendor_scope.join(", ") || "—"],
          ["Prior invoices checked", String(d.checked_history)],
          ["Earlier runs checked", String(d.checked_runs)],
        ]}
      />
      {d.supporting_evidence?.length ? <p className="rounded-md bg-warning-soft p-3 text-sm text-warning">{d.supporting_evidence.join(" ")}</p> : null}
      {all.length === 0 ? (
        <p className="text-sm text-muted-foreground">No earlier invoice shares this number or the same total within 30 days.</p>
      ) : (
        <TableWrap title="Duplicate search">
          <thead><tr><Th>Invoice</Th><Th>Vendor</Th><Th>Date</Th><Th right>Total</Th><Th>Status</Th><Th>Finding</Th></tr></thead>
          <tbody>
            {all.map((m, i) => {
              const dup = i < d.matches.length;
              return (
                <tr key={`${m.invoice_number}-${i}`} className={dup ? "bg-danger-soft/60" : undefined}>
                  <Td className="font-medium">{m.invoice_number}</Td>
                  <Td>{m.vendor_id}</Td>
                  <Td>{shortDate(m.invoice_date)}</Td>
                  <Td right>{money(m.invoice_total)}</Td>
                  <Td>{m.status}{m.paid_date ? ` ${shortDate(m.paid_date)}` : ""}</Td>
                  <Td>{dup ? <Pill tone="danger" className="mb-1">Duplicate</Pill> : <Pill tone="success" className="mb-1">Not a duplicate</Pill>}<span className="block text-xs text-muted-foreground">{m.reason}</span></Td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      )}
    </div>
  );
}

function ControlsDetail({ d }: { d: ControlsResult["details"] }) {
  return (
    <ul className="divide-y divide-border rounded-md border border-border">
      {d.controls.map((c) => (
        <li key={c.name} className="flex gap-3 px-3 py-3">
          <span className={cn("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full", c.result === "pass" ? "bg-success-soft text-success" : "bg-danger-soft text-danger")}>
            {c.result === "pass" ? <Check className="size-3" strokeWidth={3} /> : <X className="size-3" strokeWidth={3} />}
          </span>
          <div className="min-w-0 text-sm">
            <p className="font-medium">{c.name}</p>
            <p>{c.detail}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{c.explain}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function DecisionDetail({ d }: { d: { decision: string; rule: string; flags: Flag[] } }) {
  return (
    <div className="space-y-5">
      <div>
        <Label>Decision priority — first match wins</Label>
        <ol className="space-y-1.5 text-sm">
          {DECISION_PRIORITY.map((p, i) => (
            <li key={p.code} className={cn("flex items-center gap-2 rounded-md px-2 py-1", p.code === d.decision ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground")}>
              <span className="w-4 tabular-nums">{i + 1}</span>{p.label}
              {p.code === d.decision ? <span className="ml-auto text-xs font-normal">applied</span> : null}
            </li>
          ))}
        </ol>
      </div>
      <div>
        <Label>Every flag raised</Label>
        {d.flags.length === 0 ? (
          <p className="text-sm text-muted-foreground">No flags — every check passed.</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {d.flags.map((f, i) => (
              <li key={`${f.code}-${i}`} className="flex flex-wrap gap-2"><Pill tone="neutral">{f.code.replace(/_/g, " ").toLowerCase()}</Pill><span className="min-w-0 flex-1">{f.message}</span></li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function StageDetails({ stageNo, details }: { stageNo: number; details: unknown }) {
  if (!details || typeof details !== "object") {
    return <p className="text-sm text-muted-foreground">No further details for this step.</p>;
  }
  const d = details as Record<string, unknown>;
  switch (stageNo) {
    case 1:
      return (
        <Facts
          rows={[
            ["File", String(d["file_name"] ?? "—")],
            ["Pages", String(d["pages"] ?? "—")],
            ["File type", String(d["file_type"] ?? "—")],
            ["Source", String(d["source"] ?? "—")],
            ["Received", <span suppressHydrationWarning key="t">{dateTime(String(d["received_at"] ?? ""))}</span>],
          ]}
        />
      );
    case 2:
      return (
        <Facts
          rows={[
            ["Text on page 1", `${String(d["text_chars_page_1"] ?? 0)} characters`],
            ["Scanned if fewer than", `${String(d["threshold"] ?? 50)} characters`],
            ["Path taken", String(d["path"] ?? "—")],
          ]}
        />
      );
    case 3:
      return <ExtractionDetail d={details as ExtractionDetails} />;
    case 4:
      return <VendorDetail d={details as VendorResult["details"]} />;
    case 5:
      return <PoDetail d={details as PoResult["details"]} />;
    case 6:
      return <DuplicateDetail d={details as DuplicateResult["details"]} />;
    case 7:
      return <ControlsDetail d={details as ControlsResult["details"]} />;
    case 8:
      return <DecisionDetail d={details as { decision: string; rule: string; flags: Flag[] }} />;
    default:
      return null;
  }
}
