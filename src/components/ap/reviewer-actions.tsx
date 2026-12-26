import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { submitReview, routeToManual } from "@/lib/ap/demo.functions";
import { availableReviewActions, REVIEW_ACTIONS } from "@/lib/ap/rules";
import { money, dateTime } from "@/lib/ap/format";
import type { Tables } from "@/integrations/supabase/types";
import type { ReviewAction } from "@/lib/ap/types";

export function ReviewerActions({ run }: { run: Tables<"invoice_runs"> }) {
  const client = useQueryClient();
  const submit = useServerFn(submitReview);
  const manual = useServerFn(routeToManual);
  const [action, setAction] = useState<ReviewAction | null>(null);
  const [note, setNote] = useState("");
  const [reviewer, setReviewer] = useState("K. Choudhury");
  const [amount, setAmount] = useState(String(run.approved_amount || run.invoice_total || ""));
  const refresh = async () => {
    await Promise.all([client.invalidateQueries({ queryKey: ["run", run.id] }), client.invalidateQueries({ queryKey: ["runs"] }), client.invalidateQueries({ queryKey: ["run-audit", run.id] })]);
  };
  const review = useMutation({ mutationFn: submit, onSuccess: async () => { await refresh(); setAction(null); toast.success("Review saved with an audit entry."); } });
  const route = useMutation({ mutationFn: manual, onSuccess: async () => { await refresh(); toast.success("Sent to Doc Specialist. No payment released."); }, onError: (e) => toast.error(e.message) });
  const info = REVIEW_ACTIONS.find((a) => a.action === action);
  if (run.reviewer_action) {
    const stored = run.checks as { review?: { amount?: number; reviewer?: string } } | null;
    return <section aria-label="Reviewer decision" className="rounded-xl border border-success/30 bg-success-soft p-5"><h3 className="font-semibold">Resolved — {REVIEW_ACTIONS.find((a) => a.action === run.reviewer_action)?.past ?? run.reviewer_action}</h3><p className="mt-1 text-sm">Approved to pay {money(stored?.review?.amount)} · {stored?.review?.reviewer ?? "Reviewer"}</p>{run.reviewer_note ? <p className="mt-2 text-sm">{run.reviewer_note}</p> : null}<p className="mt-2 text-xs text-muted-foreground" suppressHydrationWarning>{dateTime(run.reviewed_at)} · Original rules recommendation preserved above.</p></section>;
  }
  if (run.status === "failed" && (!run.assigned_queue || run.assigned_queue === "None")) {
    return <Button variant="outline" disabled={route.isPending} onClick={() => route.mutate({ data: { runId: run.id } })}>{route.isPending ? "Routing…" : "Route to manual"}</Button>;
  }
  if (!["completed", "failed"].includes(run.status) || !run.assigned_queue || run.assigned_queue === "None") return null;
  const allowed = availableReviewActions(run);
  return <section aria-label="Review this invoice" className="rounded-xl border border-border bg-card p-5">
    <h3 className="font-semibold">Review this invoice</h3><p className="mt-1 text-sm text-muted-foreground">Check the original and the flags before deciding. Your action is recorded separately from the rules recommendation.</p>
    <div className="mt-4 flex flex-wrap gap-2">{REVIEW_ACTIONS.filter((a) => allowed.includes(a.action)).map((a) => <Button key={a.action} variant={a.action === "approve" ? "default" : "outline"} onClick={() => { review.reset(); setAction(a.action); }}>{a.label}</Button>)}</div>
    <Dialog open={action !== null} onOpenChange={(open) => { if (!open && !review.isPending) setAction(null); }}><DialogContent><DialogHeader><DialogTitle>{info?.label}</DialogTitle><DialogDescription>{info?.help} This is an open demo; the reviewer name is a label, not a verified identity.</DialogDescription></DialogHeader>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (action) review.mutate({ data: { runId: run.id, action, reviewer, note, ...(action === "approve_adjusted" ? { amount: Number(amount) } : {}) } }); }}>
        <label className="block text-sm font-medium">Reviewer name<Input value={reviewer} onChange={(e) => setReviewer(e.target.value)} required maxLength={80} className="mt-1" /></label>
        {action === "approve_adjusted" ? <label className="block text-sm font-medium">Amount to pay (USD)<Input type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required className="mt-1" /></label> : null}
        <label className="block text-sm font-medium">{action === "override" ? "Required override note" : "Review note"}<Textarea value={note} onChange={(e) => setNote(e.target.value)} required={action === "override"} maxLength={2000} className="mt-1" /></label>
        {review.isError ? <p role="alert" className="text-sm text-danger">{review.error.message}</p> : null}
        <Button type="submit" disabled={review.isPending}>{review.isPending ? "Saving…" : "Confirm review"}</Button>
      </form>
    </DialogContent></Dialog>
  </section>;
}
