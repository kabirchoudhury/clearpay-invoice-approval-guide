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
  "id, created_at, file_name, status, decision, decision_label, assigned_queue, vendor_id, invoice_number, po_number, invoice_total, approved_amount, confidence_overall, processing_ms, reviewer_action, reviewed_at" as const;

export const recentRunsQuery = queryOptions({
  queryKey: ["runs", "recent"],
  queryFn: async () =>
    unwrap(
      await supabase
        .from("invoice_runs")
        .select(RUN_LIST_COLUMNS)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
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
        .in("status", ["completed", "failed"])
        .neq("assigned_queue", "None")
        .is("reviewer_action", null)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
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

export const dashboardSummaryQuery = queryOptions({
  queryKey: ["runs", "summary"],
  queryFn: async () => {
    const [kpis, decisions] = await Promise.all([
      supabase.from("run_kpis").select("*").single(),
      supabase.from("run_decision_counts").select("*").order("decision"),
    ]);
    return { kpis: unwrap(kpis), decisions: unwrap(decisions) };
  },
});

export interface RunFilters { q?: string; decision?: string; queue?: string; date?: string; page?: number }
export const filteredRunsQuery = (filters: RunFilters) => queryOptions({
  queryKey: ["runs", "filtered", filters],
  queryFn: async () => {
    let request = supabase.from("invoice_runs").select(RUN_LIST_COLUMNS, { count: "exact" });
    const q = (filters.q ?? "").replace(/[^a-zA-Z0-9 _-]/g, "").slice(0, 80);
    if (q) request = request.or(`invoice_number.ilike.%${q}%,file_name.ilike.%${q}%,vendor_id.ilike.%${q}%,po_number.ilike.%${q}%`);
    if (filters.decision) request = request.eq("decision", filters.decision);
    if (filters.queue) request = request.eq("assigned_queue", filters.queue);
    if (filters.date && /^\d{4}-\d{2}-\d{2}$/.test(filters.date)) {
      const day = Date.parse(filters.date);
      if (Number.isFinite(day)) request = request.gte("created_at", new Date(day).toISOString()).lt("created_at", new Date(day + 86400000).toISOString());
    }
    const offset = (Math.max(1, filters.page ?? 1) - 1) * 25;
    const result = await request.order("created_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + 24);
    return { rows: unwrap(result), count: result.count ?? 0 };
  },
});
