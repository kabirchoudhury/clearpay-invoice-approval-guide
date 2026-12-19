import { queryOptions } from "@tanstack/react-query";
import { notFound } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data as T;
}

export const runQuery = (runId: string) =>
  queryOptions({
    queryKey: ["run", runId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invoice_runs")
        .select("*")
        .eq("id", runId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw notFound();
      return data;
    },
  });

export const stagesQuery = (runId: string) =>
  queryOptions({
    queryKey: ["run-stages", runId],
    queryFn: async () =>
      unwrap(await supabase.from("run_stages").select("*").eq("run_id", runId).order("stage_no")),
  });

export const auditQuery = (runId: string) =>
  queryOptions({
    queryKey: ["run-audit", runId],
    queryFn: async () =>
      unwrap(await supabase.from("audit_log").select("*").eq("run_id", runId).order("at")),
  });

const RUN_LIST_COLUMNS =
  "id, created_at, file_name, status, decision, decision_label, assigned_queue, vendor_id, invoice_number, po_number, invoice_total, approved_amount, confidence_overall, processing_ms, reviewer_action" as const;

export const recentRunsQuery = queryOptions({
  queryKey: ["runs", "recent"],
  queryFn: async () =>
    unwrap(
      await supabase
        .from("invoice_runs")
        .select(RUN_LIST_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(50),
    ),
});

export const openExceptionsQuery = queryOptions({
  queryKey: ["runs", "open-exceptions"],
  queryFn: async () =>
    unwrap(
      await supabase
        .from("invoice_runs")
        .select(RUN_LIST_COLUMNS)
        .eq("status", "completed")
        .neq("assigned_queue", "None")
        .is("reviewer_action", null)
        .order("created_at", { ascending: false })
        .limit(200),
    ),
});

export const vendorsQuery = queryOptions({
  queryKey: ["master", "vendors"],
  queryFn: async () => unwrap(await supabase.from("vendors").select("*").order("vendor_id")),
});

export const purchaseOrdersQuery = queryOptions({
  queryKey: ["master", "purchase-orders"],
  queryFn: async () => {
    const [headers, lines] = await Promise.all([
      supabase.from("po_headers").select("*").order("po_number"),
      supabase.from("po_lines").select("*").order("po_number").order("line_no"),
    ]);
    return { headers: unwrap(headers), lines: unwrap(lines) };
  },
});

export const invoiceHistoryQuery = queryOptions({
  queryKey: ["master", "invoice-history"],
  queryFn: async () =>
    unwrap(
      await supabase
        .from("invoice_history")
        .select("*")
        .order("invoice_date", { ascending: false })
        .order("id"),
    ),
});

export const contractRatesQuery = queryOptions({
  queryKey: ["master", "contract-rates"],
  queryFn: async () =>
    unwrap(await supabase.from("contract_rates").select("*").order("vendor_id").order("id")),
});

export const settingsQuery = queryOptions({
  queryKey: ["settings"],
  queryFn: async () => unwrap(await supabase.from("settings").select("*").order("key")),
});
