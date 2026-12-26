import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { reviewSchema, settingsSchema } from "./demo-schema";
import { reviewRun, saveSettings, resetDemo, routeManual } from "./demo.server";

export const submitReview = createServerFn({ method: "POST" })
  .inputValidator((d) => reviewSchema.parse(d))
  .handler(async ({ data }) => reviewRun(data));
export const updateSettings = createServerFn({ method: "POST" })
  .inputValidator((d) => settingsSchema.parse(d))
  .handler(async ({ data }) => saveSettings(data));
export const resetDemoData = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ confirmation: z.literal("RESET"), before: z.string().datetime() }).parse(d))
  .handler(async ({ data }) => resetDemo(data.before));
export const routeToManual = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ runId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => routeManual(data.runId));
