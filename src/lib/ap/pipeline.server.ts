// Server-only invoice pipeline: intake, AI reading, then the deterministic rules engine.
// The app has no sign-in, so every write goes through here with the service client.
import {
  GatewayError,
  PaymentRequiredError,
  RateLimitError,
  streamChatCompletion,
  streamResponse,
} from "@lovable.dev/ai-gateway";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Json } from "@/integrations/supabase/types";
import {
  ANOMALY_TYPES,
  CHARGE_TYPES,
  EXTRACTION_MODEL,
  EXTRACTION_PARAMETERS,
  EXTRACTION_SYSTEM_PROMPT,
  EXTRACTION_TOOL_NAME,
  REASONING_MODEL,
} from "./extraction-schema";
import { money } from "./format";
import {
  checkDuplicates,
  decide,
  fallbackReasoning,
  matchPO,
  poDuplicateEvidence,
  resolveVendor,
  runControls,
} from "./rules";
import {
  DEFAULT_SETTINGS,
  STAGES,
  type Extraction,
  type PriorInvoice,
  type ResultStatus,
  type Settings,
  type Vendor,
} from "./types";

const BUCKET = "invoices";
const SCANNED_TEXT_THRESHOLD = 50;
const json = (value: unknown) => value as Json;

const conf = z.coerce.number().min(0).max(1).catch(0);
const nStr = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((v) => (v === null || v === undefined || v === "" ? null : String(v)));
const nNum = z
  .union([z.number(), z.string()])
  .nullish()
  .transform((v) => {
    if (v === null || v === undefined || v === "") return null;
    const n = typeof v === "number" ? v : Number(v.replace(/[$,\s]/g, ""));
    return Number.isFinite(n) ? n : null;
  });

const extractionSchema = z.object({
  document_quality: z
    .object({ is_scanned: z.boolean().catch(false), issues: z.array(z.string()).catch([]) })
    .catch({ is_scanned: false, issues: [] }),
  vendor: z.object({
    name: nStr,
    address: nStr,
    phone: nStr,
    tax_id: nStr,
    remit_to_bank_name: nStr,
    remit_to_account_last4: nStr,
  }),
  invoice_number: nStr,
  invoice_date: nStr,
  po_number: nStr,
  currency: nStr,
  payment_terms: nStr,
  line_items: z
    .array(
      z.object({
        description: z.string().catch(""),
        qty: nNum,
        uom: nStr,
        unit_price: nNum,
        amount: nNum,
        charge_type: z.enum(CHARGE_TYPES).catch("OTHER"),
        confidence: conf,
      }),
    )
    .catch([]),
  subtotal: nNum,
  tax: nNum,
  total: nNum,
  anomalies: z
    .array(
      z.object({
        type: z.enum(ANOMALY_TYPES).catch("OTHER"),
        description: z.string().catch(""),
        severity: z.enum(["low", "medium", "high"]).catch("medium"),
      }),
    )
    .catch([]),
  field_confidence: z.object({
    vendor: conf,
    invoice_number: conf,
    invoice_date: conf,
    po_number: conf,
    total: conf,
    line_items: conf,
  }),
  source_snippets: z
    .object({ invoice_number: nStr, po_number: nStr, total: nStr })
    .catch({ invoice_number: null, po_number: null, total: null }),
});

/* ------------------------------------------------------------------ */
/* Small write helpers                                                 */
/* ------------------------------------------------------------------ */

async function audit(runId: string, actor: string, action: string, detail: string) {
  const { error } = await supabaseAdmin
    .from("audit_log")
    .insert({ run_id: runId, actor, action, detail });
  if (error) console.error("audit_log insert failed", error.message);
}

async function startStage(runId: string, stageNo: number) {
  const now = new Date().toISOString();
  await supabaseAdmin
    .from("run_stages")
    .update({ status: "running", started_at: now })
    .eq("run_id", runId)
    .eq("stage_no", stageNo);
  await supabaseAdmin.from("invoice_runs").update({ current_stage: stageNo }).eq("id", runId);
}

async function finishStage(
  runId: string,
  stageNo: number,
  status: ResultStatus,
  summary: string,
  details: unknown,
) {
  const { error } = await supabaseAdmin
    .from("run_stages")
    .update({ status, summary, details: json(details), finished_at: new Date().toISOString() })
    .eq("run_id", runId)
    .eq("stage_no", stageNo);
  if (error) throw new Error(`Could not save stage ${stageNo}: ${error.message}`);
  const name = STAGES.find((s) => s.no === stageNo)?.name ?? `Stage ${stageNo}`;
  await audit(runId, stageNo === 3 ? "AI reader" : "Rules engine", `${name}: ${status}`, summary);
}

async function failRun(runId: string, stageNo: number, reason: string) {
  await supabaseAdmin
    .from("run_stages")
    .update({ status: "failed", summary: reason, finished_at: new Date().toISOString() })
    .eq("run_id", runId)
    .eq("stage_no", stageNo);
  const { data: run } = await supabaseAdmin
    .from("invoice_runs")
    .select("created_at")
    .eq("id", runId)
    .maybeSingle();
  await supabaseAdmin
    .from("invoice_runs")
    .update({
      status: "failed",
      reasoning: reason,
      next_action: "Process this invoice manually, or try again.",
      processing_ms: run ? Date.now() - Date.parse(run.created_at) : null,
    })
    .eq("id", runId);
  await audit(runId, "System", "Run failed", reason);
}

/** Claims a pending stage so a repeated call cannot run it twice. */
async function claimStage(runId: string, stageNo: number): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from("run_stages")
    .update({ status: "running", started_at: new Date().toISOString() })
    .eq("run_id", runId)
    .eq("stage_no", stageNo)
    .eq("status", "pending")
    .select("id");
  if (error) throw new Error(error.message);
  return (data?.length ?? 0) > 0;
}

function aiFailureMessage(error: unknown): string {
  if (error instanceof PaymentRequiredError) {
    return "The AI reader is out of credits, so this invoice could not be read. Add credits and try again.";
  }
  if (error instanceof RateLimitError) {
    return "The AI reader is busy right now. Wait a moment and process the invoice again.";
  }
  if (error instanceof GatewayError) {
    return "The AI reader could not read this file. Try again, or process the invoice manually.";
  }
  return "Something went wrong while reading this invoice. Try again, or process it manually.";
}

/* ------------------------------------------------------------------ */
/* Stage 1–2 — Intake and document triage                              */
/* ------------------------------------------------------------------ */

export interface CreateRunInput {
  fileName: string;
  mime: "application/pdf" | "image/png" | "image/jpeg";
  fileBase64?: string | undefined;
  samplePath?: string | undefined;
  pages: number;
  textChars: number;
}

export async function createRun(input: CreateRunInput): Promise<{ runId: string }> {
  let filePath: string;
  if (input.samplePath) {
    if (!/^samples\/[\w.\- ]+$/.test(input.samplePath)) throw new Error("Unknown sample invoice.");
    filePath = input.samplePath;
  } else if (input.fileBase64) {
    const bytes = Buffer.from(input.fileBase64, "base64");
    const safe = input.fileName.replace(/[^\w.\-]+/g, "_").slice(-80);
    filePath = `uploads/${crypto.randomUUID()}-${safe}`;
    const { error } = await supabaseAdmin.storage
      .from(BUCKET)
      .upload(filePath, bytes, { contentType: input.mime });
    if (error) throw new Error(`Could not store the file: ${error.message}`);
  } else {
    throw new Error("No file was provided.");
  }

  const isPdf = input.mime === "application/pdf";
  const isScanned = !isPdf || input.textChars < SCANNED_TEXT_THRESHOLD;
  const { data: run, error } = await supabaseAdmin
    .from("invoice_runs")
    .insert({
      file_name: input.fileName,
      file_path: filePath,
      status: "processing",
      current_stage: 3,
      is_scanned: isScanned,
      checks: json({ mime: input.mime, pages: input.pages, text_chars: input.textChars }),
    })
    .select("id, created_at")
    .single();
  if (error || !run) throw new Error(`Could not start the run: ${error?.message ?? "unknown"}`);

  const now = new Date().toISOString();
  const intake = `${input.fileName} · ${input.pages} page${input.pages === 1 ? "" : "s"} · received and stored`;
  const triage = isScanned
    ? isPdf
      ? `Scanned image – no text layer (${input.textChars} chars). OCR via vision model, stricter confidence bar.`
      : "Image file – OCR via vision model, stricter confidence bar."
    : `Digital PDF (${input.textChars.toLocaleString("en-US")} chars of text on page 1)`;

  const { error: stageError } = await supabaseAdmin.from("run_stages").insert(
    STAGES.map((s) => {
      if (s.no === 1) {
        return {
          run_id: run.id,
          stage_no: 1,
          stage_name: s.name,
          status: "passed",
          summary: intake,
          details: json({
            file_name: input.fileName,
            pages: input.pages,
            file_type: input.mime,
            received_at: run.created_at,
            source: input.samplePath ? "Inbox sample" : "Upload",
          }),
          started_at: now,
          finished_at: now,
        };
      }
      if (s.no === 2) {
        return {
          run_id: run.id,
          stage_no: 2,
          stage_name: s.name,
          status: isScanned ? "warning" : "passed",
          summary: triage,
          details: json({
            text_chars_page_1: input.textChars,
            threshold: SCANNED_TEXT_THRESHOLD,
            is_scanned: isScanned,
            path: isScanned ? "Scanned path — every line must meet the confidence bar" : "Digital path",
          }),
          started_at: now,
          finished_at: now,
        };
      }
      return { run_id: run.id, stage_no: s.no, stage_name: s.name, status: "pending" };
    }),
  );
  if (stageError) throw new Error(`Could not start the run: ${stageError.message}`);

  await audit(run.id, "System", "Intake: passed", intake);
  await audit(run.id, "System", `Document triage: ${isScanned ? "warning" : "passed"}`, triage);
  return { runId: run.id };
}

/* ------------------------------------------------------------------ */
/* Stage 3 — Extraction (AI reads, never decides)                      */
/* ------------------------------------------------------------------ */

async function readInvoice(
  bytes: Buffer,
  mime: string,
  fileName: string,
  isScanned: boolean,
  textLayer: string,
): Promise<Extraction> {
  const dataUrl = `data:${mime};base64,${bytes.toString("base64")}`;
  const triageNote = isScanned
    ? "Document triage: this file has no text layer (scan or photo). Read it visually and be strict about confidence on anything obscured."
    : "Document triage: this is a digital PDF with a text layer.";
  const textNote =
    !isScanned && textLayer.trim()
      ? `\n\nText layer of the document, for reference (the document itself is authoritative):\n"""\n${textLayer.slice(0, 12000)}\n"""`
      : "";

  const stream = await streamChatCompletion({
    model: EXTRACTION_MODEL,
    messages: [
      { role: "system", content: EXTRACTION_SYSTEM_PROMPT },
      {
        role: "user",
        content: [
          { type: "text", text: `${triageNote} Read this invoice and record it.${textNote}` },
          mime === "application/pdf"
            ? { type: "file", file: { filename: fileName, file_data: dataUrl } }
            : { type: "image_url", image_url: { url: dataUrl } },
        ],
      },
    ],
    tools: [
      {
        type: "function",
        function: {
          name: EXTRACTION_TOOL_NAME,
          description: "Record every field read from the invoice.",
          parameters: EXTRACTION_PARAMETERS,
        },
      },
    ],
    tool_choice: { type: "function", function: { name: EXTRACTION_TOOL_NAME } },
  });

  let args = "";
  for await (const event of stream) {
    for (const call of event.choices?.[0]?.delta?.tool_calls ?? []) {
      args += call.function?.arguments ?? "";
    }
  }
  if (!args) throw new Error("The reader returned no structured result.");
  return extractionSchema.parse(JSON.parse(args));
}

export async function extractRun(runId: string, textLayer: string): Promise<{ ok: boolean }> {
  if (!(await claimStage(runId, 3))) return { ok: false };
  try {
    const { data: run, error } = await supabaseAdmin
      .from("invoice_runs")
      .select("file_name, file_path, is_scanned, checks")
      .eq("id", runId)
      .single();
    if (error || !run) throw new Error("Run not found.");

    const { data: blob, error: dlError } = await supabaseAdmin.storage
      .from(BUCKET)
      .download(run.file_path);
    if (dlError || !blob) throw new Error("The stored file could not be opened.");
    const bytes = Buffer.from(await blob.arrayBuffer());
    const mime =
      ((run.checks as { mime?: string } | null)?.mime ?? blob.type) || "application/pdf";

    const extraction = await readInvoice(bytes, mime, run.file_name, run.is_scanned, textLayer);

    if (!extraction.invoice_number && extraction.total === null && extraction.line_items.length === 0) {
      await failRun(
        runId,
        3,
        "This file doesn't look like an invoice — no invoice number, total or charges could be read.",
      );
      return { ok: false };
    }

    const fc = extraction.field_confidence;
    const values = [fc.vendor, fc.invoice_number, fc.invoice_date, fc.po_number, fc.total, fc.line_items];
    const overall = Math.round((values.reduce((s, n) => s + n, 0) / values.length) * 1000) / 1000;
    const lowest = Math.min(...values, ...extraction.line_items.map((l) => l.confidence));

    await supabaseAdmin
      .from("invoice_runs")
      .update({
        extraction: json(extraction),
        invoice_number: extraction.invoice_number,
        po_number: extraction.po_number,
        invoice_total: extraction.total,
        confidence_overall: overall,
      })
      .eq("id", runId);

    const fields = [
      { label: "Vendor", value: extraction.vendor.name, confidence: fc.vendor, snippet: null },
      { label: "Vendor address", value: extraction.vendor.address, confidence: fc.vendor, snippet: null },
      { label: "Vendor phone", value: extraction.vendor.phone, confidence: fc.vendor, snippet: null },
      { label: "Invoice number", value: extraction.invoice_number, confidence: fc.invoice_number, snippet: extraction.source_snippets.invoice_number },
      { label: "Invoice date", value: extraction.invoice_date, confidence: fc.invoice_date, snippet: null },
      { label: "PO number", value: extraction.po_number, confidence: fc.po_number, snippet: extraction.source_snippets.po_number },
      { label: "Payment terms", value: extraction.payment_terms, confidence: null, snippet: null },
      { label: "Remit-to bank", value: extraction.vendor.remit_to_bank_name ? `${extraction.vendor.remit_to_bank_name}${extraction.vendor.remit_to_account_last4 ? ` ****${extraction.vendor.remit_to_account_last4}` : ""}` : null, confidence: null, snippet: null },
      { label: "Subtotal", value: extraction.subtotal === null ? null : money(extraction.subtotal), confidence: null, snippet: null },
      { label: "Tax", value: extraction.tax === null ? null : money(extraction.tax), confidence: null, snippet: null },
      { label: "Total", value: extraction.total === null ? null : money(extraction.total), confidence: fc.total, snippet: extraction.source_snippets.total },
    ];
    const anomalies = extraction.anomalies.length;
    await finishStage(
      runId,
      3,
      anomalies > 0 || lowest < 0.9 ? "warning" : "passed",
      `Read ${extraction.line_items.length} line item${extraction.line_items.length === 1 ? "" : "s"}, total ${money(extraction.total)}. Lowest confidence ${lowest.toFixed(2)}. ${anomalies === 0 ? "No anomalies." : `${anomalies} anomal${anomalies === 1 ? "y" : "ies"} flagged.`}`,
      {
        fields,
        line_items: extraction.line_items,
        anomalies: extraction.anomalies,
        document_issues: extraction.document_quality.issues,
        lowest_confidence: lowest,
      },
    );
    return { ok: true };
  } catch (error) {
    console.error("extractRun failed", error);
    await failRun(runId, 3, aiFailureMessage(error));
    return { ok: false };
  }
}

/* ------------------------------------------------------------------ */
/* Stages 4–8 — Rules engine                                           */
/* ------------------------------------------------------------------ */

async function loadSettings(): Promise<Settings> {
  const { data } = await supabaseAdmin.from("settings").select("key, value");
  const settings: Settings = { ...DEFAULT_SETTINGS };
  for (const row of data ?? []) {
    const n = Number(row.value);
    if (!Number.isFinite(n)) continue;
    if (row.key in settings) settings[row.key as keyof Settings] = n;
  }
  return settings;
}

async function explain(payload: unknown): Promise<string | null> {
  try {
    const stream = await streamResponse({
      model: REASONING_MODEL,
      instructions:
        "You explain accounts-payable decisions to an AP clerk. Write 3 to 4 short plain-English sentences in one paragraph, 80 words at most: lead with the decision and its single main reason, then only the most relevant checks. Do not list every check. Use ONLY the facts in the stage results you are given: do not add, assume or recalculate anything, and do not change or question the decision — the rules engine has already made it. State the decision, the specific reason with the real numbers and names, and what was checked and passed. No bullet points, no headings, no jargon.",
      input: JSON.stringify(payload),
    });
    let text = "";
    for await (const event of stream) {
      if (event.type === "response.output_text.delta") text += event.delta;
    }
    return text.trim() || null;
  } catch (error) {
    console.error("reasoning generation failed", error);
    return null;
  }
}

export async function evaluateRun(runId: string): Promise<{ ok: boolean }> {
  const { data: run } = await supabaseAdmin
    .from("invoice_runs")
    .select("created_at, status, extraction, is_scanned, checks")
    .eq("id", runId)
    .maybeSingle();
  // Nothing to evaluate when reading failed or has not finished.
  if (!run || run.status !== "processing" || !run.extraction) return { ok: false };
  if (!(await claimStage(runId, 4))) return { ok: false };
  let stage = 4;
  try {
    const extraction = extractionSchema.parse(run.extraction);
    const settings = await loadSettings();

    // Stage 4 — Vendor resolution
    await supabaseAdmin.from("invoice_runs").update({ current_stage: 4 }).eq("id", runId);
    const { data: vendorRows } = await supabaseAdmin.from("vendors").select("*");
    const vendors: Vendor[] = vendorRows ?? [];
    const vendor = resolveVendor(extraction, vendors);
    await supabaseAdmin
      .from("invoice_runs")
      .update({ vendor_id: vendor.vendor?.vendor_id ?? null })
      .eq("id", runId);
    await finishStage(runId, 4, vendor.status, vendor.summary, vendor.details);

    // Stage 5 — PO match
    stage = 5;
    await startStage(runId, 5);
    const poNumber = (extraction.po_number ?? "").replace(/[^A-Za-z0-9]/g, "");
    const [{ data: poHeader }, { data: poLines }, { data: rates }] = await Promise.all([
      supabaseAdmin.from("po_headers").select("*").eq("po_number", poNumber).maybeSingle(),
      supabaseAdmin.from("po_lines").select("*").eq("po_number", poNumber).order("line_no"),
      supabaseAdmin
        .from("contract_rates")
        .select("*")
        .eq("vendor_id", vendor.vendor?.vendor_id ?? ""),
    ]);
    const po = matchPO(extraction, vendor.vendor, poHeader ?? null, poLines ?? [], rates ?? [], settings);
    await finishStage(runId, 5, po.status, po.summary, po.details);

    // Stage 6 — Duplicate check
    stage = 6;
    await startStage(runId, 6);
    const tax = (vendor.vendor?.tax_id ?? "").replace(/\D/g, "");
    const scope = vendors
      .filter(
        (v) =>
          v.vendor_id === vendor.vendor?.vendor_id ||
          (tax.length >= 6 && (v.tax_id ?? "").replace(/\D/g, "") === tax),
      )
      .map((v) => v.vendor_id);
    const [{ data: history }, { data: earlier }] = await Promise.all([
      supabaseAdmin
        .from("invoice_history")
        .select("vendor_id, invoice_number, invoice_date, invoice_total, status, paid_date")
        .limit(1000),
      supabaseAdmin
        .from("invoice_runs")
        .select("vendor_id, invoice_number, invoice_total, decision_label, extraction")
        .eq("status", "completed")
        .neq("id", runId)
        .in("vendor_id", scope.length > 0 ? scope : ["__none__"])
        .order("created_at", { ascending: false })
        .limit(1000),
    ]);
    const prior: PriorInvoice[] = [
      ...(history ?? []).map((h) => ({ source: "history" as const, ...h })),
      ...(earlier ?? []).map((r) => ({
        source: "run" as const,
        vendor_id: r.vendor_id,
        invoice_number: r.invoice_number,
        invoice_date: (r.extraction as { invoice_date?: string | null } | null)?.invoice_date ?? null,
        invoice_total: r.invoice_total,
        status: `Processed here: ${r.decision_label ?? "completed"}`,
        paid_date: null,
      })),
    ];
    const duplicate = checkDuplicates(extraction, vendor.vendor, vendors, prior, poDuplicateEvidence(po));
    await finishStage(runId, 6, duplicate.status, duplicate.summary, duplicate.details);

    // Stage 7 — Controls & risk
    stage = 7;
    await startStage(runId, 7);
    const controls = runControls(extraction, run.is_scanned, settings);
    await finishStage(runId, 7, controls.status, controls.summary, controls.details);

    // Stage 8 — Decision (rules decide; the AI only explains)
    stage = 8;
    await startStage(runId, 8);
    const decision = decide({ extraction, vendor, po, duplicate, controls });
    const summaries = [vendor.summary, po.summary, duplicate.summary, controls.summary];
    const reasoning =
      (await explain({
        decision: {
          outcome: decision.decision_label,
          rule_applied: decision.rule,
          invoice_total: decision.invoice_total,
          approved_amount: decision.approved_amount,
          assigned_queue: decision.assigned_queue,
          next_action: decision.next_action,
          flags: decision.flags.map((f) => f.message),
        },
        invoice: {
          vendor: vendor.vendor?.vendor_name ?? extraction.vendor.name,
          vendor_id: vendor.vendor?.vendor_id ?? null,
          invoice_number: extraction.invoice_number,
          po_number: extraction.po_number,
        },
        stage_results: {
          vendor_resolution: { result: vendor.status, summary: vendor.summary, why: vendor.details.why },
          po_match: { result: po.status, summary: po.summary, lines: po.details.rows.map((r) => `${r.invoice_description}: ${r.note}`) },
          duplicate_check: { result: duplicate.status, summary: duplicate.summary },
          controls: { result: controls.status, checks: controls.details.controls.map((c) => `${c.name}: ${c.result} — ${c.detail}`) },
        },
      })) ?? fallbackReasoning(decision, summaries);

    const processingMs = Date.now() - Date.parse(run.created_at);
    const { error: saveError } = await supabaseAdmin
      .from("invoice_runs")
      .update({
        status: "completed",
        current_stage: 8,
        decision: decision.decision,
        decision_label: decision.decision_label,
        assigned_queue: decision.assigned_queue,
        approved_amount: decision.approved_amount,
        next_action: decision.next_action,
        reasoning,
        processing_ms: processingMs,
        checks: json({
          ...((run.checks as Record<string, unknown> | null) ?? {}),
          flags: decision.flags,
          rule: decision.rule,
          short_pay_amount: po.short_pay_amount,
          settings,
        }),
      })
      .eq("id", runId);
    if (saveError) throw new Error(saveError.message);

    const decisionStatus: ResultStatus =
      decision.decision === "AUTO_APPROVE"
        ? "passed"
        : decision.decision.startsWith("HOLD")
          ? "failed"
          : "warning";
    await finishStage(
      runId,
      8,
      decisionStatus,
      `${decision.decision_label} — ${decision.rule}`,
      { decision: decision.decision, label: decision.decision_label, rule: decision.rule, queue: decision.assigned_queue, approved_amount: decision.approved_amount, invoice_total: decision.invoice_total, flags: decision.flags },
    );
    await audit(
      runId,
      "Rules engine",
      `Decision: ${decision.decision_label}`,
      `Approved ${money(decision.approved_amount)} of ${money(decision.invoice_total)}. Queue: ${decision.assigned_queue}. ${decision.next_action}`,
    );
    return { ok: true };
  } catch (error) {
    console.error("evaluateRun failed", error);
    await failRun(
      runId,
      stage,
      "Something went wrong while checking this invoice. Try again, or process it manually.",
    );
    return { ok: false };
  }
}

/* ------------------------------------------------------------------ */
/* Files                                                               */
/* ------------------------------------------------------------------ */

export async function signedInvoiceUrl(path: string): Promise<string> {
  if (!/^(samples|uploads)\/[\w.\- ]+$/.test(path)) throw new Error("Unknown file.");
  const { data, error } = await supabaseAdmin.storage.from(BUCKET).createSignedUrl(path, 600);
  if (error || !data) throw new Error("The file could not be opened.");
  return data.signedUrl;
}

export async function listSamples(): Promise<{ name: string; path: string; size: number }[]> {
  const { data, error } = await supabaseAdmin.storage
    .from(BUCKET)
    .list("samples", { limit: 100, sortBy: { column: "name", order: "asc" } });
  if (error) throw new Error("The inbox could not be loaded.");
  return (data ?? [])
    .filter((f) => /\.(pdf|png|jpe?g)$/i.test(f.name))
    .map((f) => ({
      name: f.name,
      path: `samples/${f.name}`,
      size: Number((f.metadata as { size?: number } | null)?.size ?? 0),
    }));
}
