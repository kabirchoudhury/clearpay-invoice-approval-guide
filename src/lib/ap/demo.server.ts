import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { z } from "zod";
import { reviewSchema } from "./demo-schema";
import { reviewOutcome } from "./rules";
import type { Settings } from "./types";

export async function reviewRun(input: z.infer<typeof reviewSchema>) {
  const { data: run, error } = await supabaseAdmin.from("invoice_runs").select("*").eq("id", input.runId).single();
  if (error || !run) throw new Error("The invoice could not be loaded. Try again.");
  if (run.reviewer_action) throw new Error("This invoice has already been reviewed. Refresh to see the result.");
  if (!['completed', 'failed'].includes(run.status) || !run.assigned_queue || run.assigned_queue === "None") {
    throw new Error("This invoice is not waiting for review.");
  }
  const outcome = reviewOutcome(run, input);
  if (!outcome.ok) throw new Error(outcome.error);
  const { error: saveError } = await supabaseAdmin.rpc("record_demo_review", {
    p_run: input.runId, p_action: input.action, p_amount: outcome.approved_amount,
    p_note: input.note, p_reviewer: input.reviewer,
  });
  if (saveError) throw new Error("The review could not be saved. Refresh and try again.");
  return { ok: true };
}
export async function saveSettings(settings: Settings) {
  const { error } = await supabaseAdmin.from("settings").upsert(Object.entries(settings).map(([key, value]) => ({ key, value })));
  if (error) throw new Error("The settings could not be saved. Try again.");
  return { ok: true };
}
export async function resetDemo(before: string) {
  if (Date.parse(before) > Date.now() + 5000) throw new Error("Refresh Settings and confirm the reset again.");
  const { error } = await supabaseAdmin.rpc("reset_demo_runs", { p_before: before });
  if (error) throw new Error("The demo could not be reset. Please try again.");
  return { ok: true };
}
export async function routeManual(runId: string) {
  const { error } = await supabaseAdmin.rpc("route_demo_manual", { p_run: runId });
  if (error) throw new Error("This invoice could not be routed. Refresh and try again.");
  return { ok: true };
}
