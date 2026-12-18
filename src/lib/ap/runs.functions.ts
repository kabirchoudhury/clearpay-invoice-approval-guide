import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  createRun,
  evaluateRun,
  extractRun,
  listSamples,
  signedInvoiceUrl,
} from "./pipeline.server";

const MAX_BASE64 = 14_000_000; // ~10 MB file

export const startInvoiceRun = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        fileName: z.string().min(1).max(200),
        mime: z.enum(["application/pdf", "image/png", "image/jpeg"]),
        fileBase64: z.string().max(MAX_BASE64).optional(),
        samplePath: z.string().max(200).optional(),
        pages: z.number().int().min(1).max(500),
        textChars: z.number().int().min(0),
      })
      .parse(d),
  )
  .handler(async ({ data }) => createRun(data));

export const extractInvoice = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ runId: z.string().uuid(), textLayer: z.string().max(40_000) }).parse(d),
  )
  .handler(async ({ data }) => extractRun(data.runId, data.textLayer));

export const evaluateInvoice = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ runId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => evaluateRun(data.runId));

export const getInvoiceFileUrl = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ path: z.string().min(1).max(300) }).parse(d))
  .handler(async ({ data }) => ({ url: await signedInvoiceUrl(data.path) }));

export const getSampleInvoices = createServerFn({ method: "GET" }).handler(async () =>
  listSamples(),
);
