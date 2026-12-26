CREATE FUNCTION public.record_demo_review(p_run uuid, p_action text, p_amount numeric, p_note text, p_reviewer text) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE r public.invoice_runs%ROWTYPE;
BEGIN
 SELECT * INTO r FROM invoice_runs WHERE id = p_run FOR UPDATE;
 IF NOT FOUND OR r.status NOT IN ('completed','failed') OR r.reviewer_action IS NOT NULL OR r.assigned_queue IS NULL OR r.assigned_queue = 'None' THEN RAISE EXCEPTION 'Run is not awaiting review'; END IF;
 IF p_action NOT IN ('approve','approve_adjusted','reject','override') OR length(trim(p_reviewer)) = 0 OR length(p_reviewer) > 80 OR length(p_note) > 2000 THEN RAISE EXCEPTION 'Invalid review'; END IF;
 IF p_amount IS NULL OR p_amount < 0 OR p_amount = 'NaN'::numeric THEN RAISE EXCEPTION 'Invalid amount'; END IF;
 IF p_action = 'override' AND (length(trim(p_note)) = 0 OR r.invoice_total IS NULL OR p_amount <> r.invoice_total) THEN RAISE EXCEPTION 'Override requires note and total'; END IF;
 IF p_action = 'approve' AND (r.decision IS NULL OR r.decision LIKE 'HOLD%' OR r.invoice_total IS NULL OR p_amount <> CASE WHEN r.decision = 'APPROVE_SHORT_PAY' THEN r.approved_amount ELSE r.invoice_total END) THEN RAISE EXCEPTION 'Approve cannot release hold'; END IF;
 IF p_action = 'approve_adjusted' AND (p_amount <= 0 OR (r.invoice_total IS NOT NULL AND p_amount > r.invoice_total)) THEN RAISE EXCEPTION 'Adjusted amount outside invoice'; END IF;
 IF p_action = 'reject' AND p_amount <> 0 THEN RAISE EXCEPTION 'Reject must pay zero'; END IF;
 UPDATE invoice_runs SET reviewer_action = p_action, reviewer_note = p_note, reviewed_at = now(), checks = coalesce(checks, '{}'::jsonb) || jsonb_build_object('review', jsonb_build_object('amount',p_amount,'reviewer',p_reviewer,'action',p_action)) WHERE id = p_run;
 INSERT INTO audit_log (run_id, actor, action, detail) VALUES (p_run, 'Reviewer ' || p_reviewer, CASE p_action WHEN 'approve' THEN 'Approved' WHEN 'approve_adjusted' THEN 'Approved adjusted amount' WHEN 'reject' THEN 'Rejected / returned to vendor' ELSE 'Overrode decision' END, 'Approved to pay $' || to_char(p_amount, 'FM999999999990.00') || CASE WHEN length(p_note)>0 THEN ' — ' || p_note ELSE '' END);
END; $$;

CREATE FUNCTION public.route_demo_manual(p_run uuid) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
 UPDATE invoice_runs SET assigned_queue='Doc Specialist', next_action='A document specialist will check the original and enter the correct amount before payment.' WHERE id=p_run AND status='failed' AND reviewer_action IS NULL AND (assigned_queue IS NULL OR assigned_queue='None');
 IF NOT FOUND THEN RAISE EXCEPTION 'Run is not an unrouted failed invoice'; END IF;
 INSERT INTO audit_log (run_id, actor, action, detail) VALUES (p_run, 'Demo user', 'Routed to manual', 'Sent to Doc Specialist. No payment released.');
END; $$;

CREATE FUNCTION public.reset_demo_runs(p_before timestamptz) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
 IF p_before IS NULL OR p_before > now() + interval '5 seconds' THEN RAISE EXCEPTION 'Invalid reset cutoff'; END IF;
 DELETE FROM audit_log WHERE run_id IN (SELECT id FROM invoice_runs WHERE created_at <= p_before);
 DELETE FROM run_stages WHERE run_id IN (SELECT id FROM invoice_runs WHERE created_at <= p_before);
 DELETE FROM invoice_runs WHERE created_at <= p_before;
END; $$;
REVOKE ALL ON FUNCTION public.record_demo_review(uuid,text,numeric,text,text), public.route_demo_manual(uuid), public.reset_demo_runs(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_demo_review(uuid,text,numeric,text,text), public.route_demo_manual(uuid), public.reset_demo_runs(timestamptz) TO service_role;