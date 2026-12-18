import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { Fragment, useState, type ReactNode } from "react";
import { Page, PageHeader } from "@/components/ap/app-shell";
import { Pill } from "@/components/ap/status";
import { money, shortDate } from "@/lib/ap/format";
import {
  contractRatesQuery,
  invoiceHistoryQuery,
  purchaseOrdersQuery,
  vendorsQuery,
} from "@/lib/ap/queries";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "vendors", label: "Vendors" },
  { id: "purchase-orders", label: "Purchase Orders" },
  { id: "invoice-history", label: "Invoice History" },
  { id: "contract-rates", label: "Contract Rates" },
] as const;

export const Route = createFileRoute("/master-data")({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => {
    const tab = search["tab"];
    return typeof tab === "string" ? { tab } : {};
  },
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(vendorsQuery),
      context.queryClient.ensureQueryData(purchaseOrdersQuery),
      context.queryClient.ensureQueryData(invoiceHistoryQuery),
      context.queryClient.ensureQueryData(contractRatesQuery),
    ]);
  },
  head: () => ({
    meta: [
      { title: "Master Data — ClearPay AP" },
      { name: "description", content: "Vendors, purchase orders, invoice history and contract rates that every invoice is checked against." },
      { property: "og:title", content: "Master Data — ClearPay AP" },
      { property: "og:description", content: "The reference records behind every invoice decision." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MasterData,
  errorComponent: () => (
    <Page>
      <PageHeader title="Master Data" description="The records could not be loaded. Refresh the page to try again." />
    </Page>
  ),
  notFoundComponent: () => null,
});

const TH = "px-4 py-2.5 text-left text-xs font-medium tracking-wide text-muted-foreground uppercase whitespace-nowrap";
const TD = "px-4 py-3 align-top";

function DataTable({ head, children, min = 820 }: { head: string[]; children: ReactNode; min?: number }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full border-collapse text-sm" style={{ minWidth: min }}>
        <thead className="bg-muted">
          <tr>
            {head.map((h) => (
              <th key={h} className={cn(TH, /Total|Billed|Remaining|Amount|Rate|Qty|Unit/.test(h) && "text-right")}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-t [&>tr]:border-border">{children}</tbody>
      </table>
    </div>
  );
}

function Vendors() {
  const { data } = useSuspenseQuery(vendorsQuery);
  return (
    <DataTable head={["Vendor ID", "Name", "Branch", "Category", "Status", "Bank on file", "Terms", "Tax ID", "Phone on file"]} min={1100}>
      {data.map((v) => (
        <tr key={v.vendor_id}>
          <td className={cn(TD, "font-medium whitespace-nowrap")}>{v.vendor_id}</td>
          <td className={TD}>
            {v.vendor_name}
            {v.aliases ? <span className="block text-xs text-muted-foreground">Also: {v.aliases.split("|").join(", ")}</span> : null}
          </td>
          <td className={TD}>{v.branch}</td>
          <td className={TD}>{v.category}</td>
          <td className={TD}><Pill tone={v.status === "Active" ? "success" : "danger"}>{v.status}</Pill></td>
          <td className={cn(TD, "whitespace-nowrap")}>{v.remit_to_bank}</td>
          <td className={cn(TD, "whitespace-nowrap")}>{v.payment_terms}</td>
          <td className={cn(TD, "whitespace-nowrap tabular-nums")}>{v.tax_id}</td>
          <td className={cn(TD, "whitespace-nowrap tabular-nums")}>{v.phone_on_file}</td>
        </tr>
      ))}
    </DataTable>
  );
}

function PurchaseOrders() {
  const { data } = useSuspenseQuery(purchaseOrdersQuery);
  const [open, setOpen] = useState<string[]>([]);
  return (
    <DataTable head={["", "PO number", "Vendor", "Date", "Description", "Status", "PO Total", "Billed", "Remaining"]} min={980}>
      {data.headers.map((po) => {
        const expanded = open.includes(po.po_number);
        const lines = data.lines.filter((l) => l.po_number === po.po_number);
        return (
          <Fragment key={po.po_number}>
            <tr>
              <td className="py-3 pl-3">
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-label={`${expanded ? "Hide" : "Show"} lines for PO ${po.po_number}`}
                  onClick={() => setOpen((o) => (expanded ? o.filter((n) => n !== po.po_number) : [...o, po.po_number]))}
                  className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
                >
                  <ChevronRight className={cn("size-4 transition-transform", expanded && "rotate-90")} />
                </button>
              </td>
              <td className={cn(TD, "font-medium tabular-nums")}>{po.po_number}</td>
              <td className={TD}>{po.vendor_id}</td>
              <td className={cn(TD, "whitespace-nowrap")}>{shortDate(po.po_date)}</td>
              <td className={TD}>{po.description}<span className="block text-xs text-muted-foreground">Requested by {po.requester}</span></td>
              <td className={TD}><Pill tone={po.status === "Open" ? "success" : "info"}>{po.status}</Pill></td>
              <td className={cn(TD, "text-right tabular-nums")}>{money(po.po_total)}</td>
              <td className={cn(TD, "text-right tabular-nums")}>{money(po.invoiced_to_date)}</td>
              <td className={cn(TD, "text-right font-medium tabular-nums")}>{money(po.remaining_balance)}</td>
            </tr>
            {expanded ? (
              <tr className="bg-muted/50">
                <td />
                <td colSpan={8} className="px-4 py-4">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-xs text-muted-foreground">
                        <th className="pb-2 text-left font-medium">Line</th>
                        <th className="pb-2 text-left font-medium">Description</th>
                        <th className="pb-2 text-left font-medium">Charge type</th>
                        <th className="pb-2 text-right font-medium">Qty</th>
                        <th className="pb-2 text-right font-medium">Unit price</th>
                        <th className="pb-2 text-right font-medium">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map((l) => (
                        <tr key={l.id} className="border-t border-border">
                          <td className="py-2 tabular-nums">{l.line_no}</td>
                          <td className="py-2 pr-4">{l.description}</td>
                          <td className="py-2">{(l.charge_type ?? "").replace(/_/g, " ")}</td>
                          <td className="py-2 text-right tabular-nums">{l.qty} {l.uom}</td>
                          <td className="py-2 text-right tabular-nums">{money(l.unit_price)}</td>
                          <td className="py-2 text-right font-medium tabular-nums">{money(l.line_amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </td>
              </tr>
            ) : null}
          </Fragment>
        );
      })}
    </DataTable>
  );
}

function InvoiceHistory() {
  const { data } = useSuspenseQuery(invoiceHistoryQuery);
  return (
    <DataTable head={["Invoice number", "Vendor", "Invoice date", "PO", "Status", "Paid", "Total"]}>
      {data.map((h) => (
        <tr key={h.id}>
          <td className={cn(TD, "font-medium")}>{h.invoice_number}</td>
          <td className={TD}>{h.vendor_id}</td>
          <td className={TD}>{shortDate(h.invoice_date)}</td>
          <td className={cn(TD, "tabular-nums")}>{h.po_number}</td>
          <td className={TD}><Pill tone={h.status === "Paid" ? "success" : "info"}>{h.status}</Pill></td>
          <td className={TD}>{shortDate(h.paid_date)}</td>
          <td className={cn(TD, "text-right font-medium tabular-nums")}>{money(h.invoice_total)}</td>
        </tr>
      ))}
    </DataTable>
  );
}

function ContractRates() {
  const { data } = useSuspenseQuery(contractRatesQuery);
  return (
    <DataTable head={["Vendor", "Charge type", "Free time", "Rule", "Rate"]}>
      {data.map((r) => (
        <tr key={r.id}>
          <td className={cn(TD, "font-medium")}>{r.vendor_id}</td>
          <td className={TD}>{(r.charge_type ?? "").replace(/_/g, " ")}</td>
          <td className={TD}>{r.free_time ?? "—"}</td>
          <td className={TD}>{r.rule}</td>
          <td className={cn(TD, "text-right whitespace-nowrap tabular-nums")}>
            {Number.isFinite(Number(r.rate)) ? `${money(Number(r.rate))} / ${r.uom ?? ""}` : r.rate}
          </td>
        </tr>
      ))}
    </DataTable>
  );
}

function MasterData() {
  const { tab } = Route.useSearch();
  const active = TABS.find((t) => t.id === tab)?.id ?? "vendors";
  return (
    <Page>
      <PageHeader
        title="Master Data"
        description="The reference records every invoice is checked against. Read-only."
      />
      <nav aria-label="Master data" className="flex gap-1 overflow-x-auto border-b border-border">
        {TABS.map((t) => (
          <Link
            key={t.id}
            to="/master-data"
            search={{ tab: t.id }}
            aria-current={t.id === active ? "page" : undefined}
            className={cn(
              "-mb-px shrink-0 border-b-2 px-4 py-2.5 text-sm font-medium",
              t.id === active
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {active === "vendors" ? <Vendors /> : null}
      {active === "purchase-orders" ? <PurchaseOrders /> : null}
      {active === "invoice-history" ? <InvoiceHistory /> : null}
      {active === "contract-rates" ? <ContractRates /> : null}
    </Page>
  );
}
