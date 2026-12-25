CREATE VIEW public.run_kpis WITH (security_invoker = on) AS
SELECT
  count(*) FILTER (WHERE status = 'completed')::int AS processed,
  count(*) FILTER (WHERE status = 'completed' AND decision = 'AUTO_APPROVE')::int AS auto_approved,
  coalesce(sum(invoice_total) FILTER (WHERE status = 'completed'), 0)::float8 AS value_processed,
  coalesce(sum(invoice_total) FILTER (WHERE status = 'completed' AND decision LIKE 'HOLD%'), 0)::float8 AS value_held,
  (avg(processing_ms) FILTER (WHERE status = 'completed'))::float8 AS avg_processing_ms,
  count(*) FILTER (
    WHERE status IN ('completed', 'failed')
      AND assigned_queue IS NOT NULL AND assigned_queue <> 'None'
      AND reviewer_action IS NULL
  )::int AS open_exceptions
FROM public.invoice_runs;

CREATE VIEW public.run_decision_counts WITH (security_invoker = on) AS
SELECT decision, count(*)::int AS runs
FROM public.invoice_runs
WHERE status = 'completed' AND decision IS NOT NULL
GROUP BY decision;

GRANT SELECT ON public.run_kpis, public.run_decision_counts TO anon, authenticated;
GRANT ALL ON public.run_kpis, public.run_decision_counts TO service_role;