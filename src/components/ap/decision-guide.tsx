import { DECISION_PRIORITY } from "@/lib/ap/rules";
export function DecisionGuide() {
  return <details className="rounded-lg border border-border bg-muted/40 p-4"><summary className="cursor-pointer text-sm font-semibold">How decisions are made</summary><p className="mt-3 text-sm text-muted-foreground">Rules decide in this order — the first matching rule wins. AI only reads the invoice and explains the result.</p><ol className="mt-3 space-y-1 text-sm">{DECISION_PRIORITY.map((p, i) => <li key={p.code}>{i + 1}. {p.label}</li>)}</ol></details>;
}
