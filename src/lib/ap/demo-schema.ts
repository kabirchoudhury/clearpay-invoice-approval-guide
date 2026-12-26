import { z } from "zod";

export const settingsSchema = z.object({
  high_value_threshold: z.number().positive().max(1_000_000_000),
  price_tolerance_pct: z.number().min(0).max(100),
  price_tolerance_abs: z.number().min(0).max(1_000_000),
  fuel_tolerance_pct: z.number().min(0).max(100),
  min_confidence: z.number().min(0).max(1),
});
export const reviewSchema = z.object({
  runId: z.string().uuid(),
  action: z.enum(["approve", "approve_adjusted", "reject", "override"]),
  amount: z.number().finite().optional(),
  note: z.string().trim().max(2000),
  reviewer: z.string().trim().min(1).max(80),
});
