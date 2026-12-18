import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Page, PageHeader } from "@/components/ap/app-shell";
import { money } from "@/lib/ap/format";
import { settingsQuery } from "@/lib/ap/queries";

const INFO: Record<string, { label: string; text: string; show: (n: number) => string }> = {
  high_value_threshold: {
    label: "High-value threshold",
    text: "Invoices above this total always go to the Controller, even when every check passes.",
    show: (n) => money(n),
  },
  price_tolerance_pct: {
    label: "Price tolerance (percent)",
    text: "A line may differ from its PO line by this percentage, or the dollar limit below — whichever is smaller.",
    show: (n) => `${n}%`,
  },
  price_tolerance_abs: {
    label: "Price tolerance (dollars)",
    text: "The most a line may differ from its PO line in dollars.",
    show: (n) => money(n),
  },
  fuel_tolerance_pct: {
    label: "Fuel surcharge tolerance",
    text: "Fuel surcharges move weekly, so they may differ from the PO estimate by this percentage.",
    show: (n) => `${n}%`,
  },
  min_confidence: {
    label: "Minimum reading confidence",
    text: "If any key field is read with less confidence than this, a document specialist reviews the invoice.",
    show: (n) => n.toFixed(2),
  },
};

export const Route = createFileRoute("/settings")({
  loader: ({ context }) => context.queryClient.ensureQueryData(settingsQuery),
  head: () => ({
    meta: [
      { title: "Settings — ClearPay AP" },
      { name: "description", content: "The thresholds and tolerances the ClearPay AP rules engine uses." },
      { property: "og:title", content: "Settings — ClearPay AP" },
      { property: "og:description", content: "Thresholds and tolerances used to decide each invoice." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Settings,
  errorComponent: () => (
    <Page>
      <PageHeader title="Settings" description="The settings could not be loaded. Refresh the page to try again." />
    </Page>
  ),
  notFoundComponent: () => null,
});

function Settings() {
  const { data: rows } = useSuspenseQuery(settingsQuery);
  return (
    <Page>
      <PageHeader
        title="Settings"
        description="The thresholds the rules engine reads on every run."
      />
      <dl className="max-w-3xl divide-y divide-border rounded-lg border border-border">
        {Object.entries(INFO).map(([key, info]) => {
          const row = rows.find((r) => r.key === key);
          return (
            <div key={key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-6 px-5 py-4">
              <div className="min-w-0">
                <dt className="text-sm font-semibold">{info.label}</dt>
                <p className="mt-0.5 text-sm text-muted-foreground">{info.text}</p>
              </div>
              <dd className="text-lg font-semibold tabular-nums">
                {row ? info.show(Number(row.value)) : "—"}
              </dd>
            </div>
          );
        })}
      </dl>
    </Page>
  );
}
