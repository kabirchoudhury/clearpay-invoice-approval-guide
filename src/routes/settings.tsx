import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Page, PageHeader } from "@/components/ap/app-shell";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { resetDemoData, updateSettings } from "@/lib/ap/demo.functions";
import { settingsQuery } from "@/lib/ap/queries";
import { DEFAULT_SETTINGS, type Settings as SettingsValues } from "@/lib/ap/types";

type Key = keyof SettingsValues;

const INFO: Record<Key, { label: string; text: string; unit: string; step: string; min: number; max: number }> = {
  high_value_threshold: {
    label: "High-value threshold",
    text: "Invoices above this total always go to the Controller, even when every check passes.",
    unit: "USD",
    step: "100",
    min: 1,
    max: 1_000_000_000,
  },
  price_tolerance_pct: {
    label: "Price tolerance (percent)",
    text: "A line may differ from its PO line by this percentage, or the dollar limit below — whichever is smaller.",
    unit: "%",
    step: "0.1",
    min: 0,
    max: 100,
  },
  price_tolerance_abs: {
    label: "Price tolerance (dollars)",
    text: "The most a line may differ from its PO line in dollars.",
    unit: "USD",
    step: "1",
    min: 0,
    max: 1_000_000,
  },
  fuel_tolerance_pct: {
    label: "Fuel surcharge tolerance",
    text: "Fuel surcharges move weekly, so they may differ from the PO estimate by this percentage.",
    unit: "%",
    step: "0.1",
    min: 0,
    max: 100,
  },
  min_confidence: {
    label: "Minimum reading confidence",
    text: "If any key field is read with less confidence than this, a document specialist reviews the invoice.",
    unit: "0–1",
    step: "0.01",
    min: 0,
    max: 1,
  },
};

const KEYS = Object.keys(INFO) as Key[];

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
  const client = useQueryClient();
  const save = useServerFn(updateSettings);
  const reset = useServerFn(resetDemoData);

  const stored = (key: Key) => {
    const row = rows.find((r) => r.key === key);
    const n = row ? Number(row.value) : NaN;
    return Number.isFinite(n) ? n : DEFAULT_SETTINGS[key];
  };
  const [values, setValues] = useState<Record<Key, string>>(
    () => Object.fromEntries(KEYS.map((k) => [k, String(stored(k))])) as Record<Key, string>,
  );
  const dirty = KEYS.some((k) => Number(values[k]) !== stored(k));

  const saving = useMutation({
    mutationFn: save,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["settings"] });
      toast.success("Settings saved. The next invoice uses the new rules.");
    },
    onError: (e) => toast.error(e.message),
  });
  const resetting = useMutation({
    mutationFn: reset,
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["runs"] }),
        client.invalidateQueries({ queryKey: ["run"] }),
        client.invalidateQueries({ queryKey: ["run-stages"] }),
        client.invalidateQueries({ queryKey: ["run-audit"] }),
      ]);
      toast.success("Demo reset. Run history cleared; master data and settings kept.");
    },
    onError: (e) => toast.error(e.message),
  });

  const onSave = (e: React.FormEvent) => {
    e.preventDefault();
    const data = Object.fromEntries(KEYS.map((k) => [k, Number(values[k])])) as SettingsValues;
    saving.mutate({ data });
  };

  return (
    <Page>
      <PageHeader title="Settings" description="The thresholds the rules engine reads on every run. Changes apply to the next invoice." />

      <form onSubmit={onSave} className="max-w-3xl space-y-4">
        <div className="divide-y divide-border rounded-lg border border-border">
          {KEYS.map((key) => {
            const info = INFO[key];
            return (
              <div key={key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-6 px-5 py-4">
                <label htmlFor={key} className="min-w-0">
                  <span className="block text-sm font-semibold">{info.label}</span>
                  <span className="mt-0.5 block text-sm text-muted-foreground">{info.text}</span>
                </label>
                <div className="flex items-center gap-2">
                  <Input
                    id={key}
                    type="number"
                    inputMode="decimal"
                    required
                    min={info.min}
                    max={info.max}
                    step={info.step}
                    value={values[key]}
                    onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))}
                    className="w-36 text-right tabular-nums"
                  />
                  <span className="w-10 text-xs text-muted-foreground">{info.unit}</span>
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!dirty || saving.isPending}>
            {saving.isPending ? "Saving…" : "Save settings"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={saving.isPending}
            onClick={() => setValues(Object.fromEntries(KEYS.map((k) => [k, String(DEFAULT_SETTINGS[k])])) as Record<Key, string>)}
          >
            Restore defaults
          </Button>
        </div>
      </form>

      <section aria-label="Demo data" className="max-w-3xl rounded-lg border border-border p-5">
        <h2 className="text-sm font-semibold">Reset demo data</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Deletes every processed invoice, its steps and its audit trail, so the sample invoices can be run again
          without being flagged as duplicates. Vendors, purchase orders, invoice history and settings are kept.
        </p>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="outline" className="mt-4" disabled={resetting.isPending}>
              {resetting.isPending ? "Resetting…" : "Reset demo data"}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete all processed invoices?</AlertDialogTitle>
              <AlertDialogDescription>
                This removes every run, its steps and its audit trail. It cannot be undone. Master data and settings
                stay as they are.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() =>
                  resetting.mutate({ data: { confirmation: "RESET", before: new Date().toISOString() } })
                }
              >
                Delete run history
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </section>
    </Page>
  );
}
