// Deterministic rules engine for ClearPay AP.
// AI reads, rules decide, humans own the exceptions: nothing in this file calls a model.
import { money, shortDate } from "./format";
import type {
  ContractRate,
  ControlCheck,
  ControlsResult,
  Decision,
  DuplicateMatch,
  DuplicateResult,
  ExtractedLine,
  Extraction,
  Flag,
  PoHeader,
  PoLine,
  PoMatchRow,
  PoResult,
  PriorInvoice,
  ResultStatus,
  ReviewAction,
  Settings,
  Vendor,
  VendorCandidate,
  VendorResult,
} from "./types";

const round2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: number | string | null | undefined): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/* ------------------------------------------------------------------ */
/* Text helpers                                                        */
/* ------------------------------------------------------------------ */

const COMPANY_WORDS = new Set(["inc", "llc", "co", "corp", "corporation", "company", "ltd"]);

export function normalizeName(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w && !COMPANY_WORDS.has(w))
    .join(" ");
}

export function normalizeInvoiceNumber(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .replace(/^0+/, "");
}

const digits = (value: string | null | undefined) => (value ?? "").replace(/\D/g, "");
const last4 = (value: string | null | undefined) => {
  const d = digits(value);
  return d.length >= 4 ? d.slice(-4) : null;
};

function tokens(value: string | null | undefined): Set<string> {
  return new Set(
    (value ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .split(" ")
      .filter((w) => w.length > 1),
  );
}

export function similarity(a: string | null | undefined, b: string | null | undefined): number {
  const ta = tokens(a);
  const tb = tokens(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared += 1;
  return shared / (ta.size + tb.size - shared);
}

/** "Dallas TX (HQ)" -> "dallas"; "El Paso TX" -> "el paso". */
export function branchCity(branch: string | null | undefined): string {
  if (!branch) return "";
  return branch
    .replace(/\(.*?\)/g, "")
    .trim()
    .replace(/\s+[A-Z]{2}$/, "")
    .trim()
    .toLowerCase();
}

function daysBetween(a: string | null, b: string | null): number | null {
  if (!a || !b) return null;
  const da = Date.parse(a.slice(0, 10));
  const db = Date.parse(b.slice(0, 10));
  if (Number.isNaN(da) || Number.isNaN(db)) return null;
  return Math.abs(da - db) / 86_400_000;
}

function worst(statuses: ResultStatus[]): ResultStatus {
  if (statuses.includes("failed")) return "failed";
  if (statuses.includes("warning")) return "warning";
  return "passed";
}

/* ------------------------------------------------------------------ */
/* Stage 4 — Vendor resolution                                         */
/* ------------------------------------------------------------------ */

export function resolveVendor(extraction: Extraction, vendors: Vendor[]): VendorResult {
  const exName = extraction.vendor.name;
  const exNorm = normalizeName(exName);
  const exTax = digits(extraction.vendor.tax_id);
  const exPhone = digits(extraction.vendor.phone);
  const where = `${extraction.vendor.address ?? ""} ${exName ?? ""}`.toLowerCase();
  const invoiceLast4 = last4(extraction.vendor.remit_to_account_last4);

  const nameHit = (candidate: string) => {
    const c = normalizeName(candidate);
    if (!c || !exNorm) return false;
    if (c === exNorm) return true;
    // "Crossborder Customs Brokerage Inc. - El Paso" still names the master record.
    return c.length >= 6 && (exNorm.includes(c) || (exNorm.length >= 6 && c.includes(exNorm)));
  };

  const direct = vendors.filter((v) => {
    const names = [v.vendor_name, ...(v.aliases ? v.aliases.split("|") : [])];
    return (
      names.some(nameHit) ||
      (exTax.length >= 6 && digits(v.tax_id) === exTax) ||
      (exPhone.length >= 10 && digits(v.phone_on_file) === exPhone)
    );
  });
  // Pull in every record sharing a tax ID with a hit, so branches and stale duplicates are weighed.
  const taxIds = new Set(direct.map((v) => digits(v.tax_id)).filter((t) => t.length >= 6));
  const pool = vendors.filter((v) => direct.includes(v) || taxIds.has(digits(v.tax_id)));

  const scored = pool.map((v) => {
    const matched: string[] = [];
    let score = 0;
    const names = [v.vendor_name, ...(v.aliases ? v.aliases.split("|") : [])];
    const exact = names.some((n) => normalizeName(n) === exNorm && exNorm !== "");
    if (exact) {
      matched.push("name");
      score += 6;
    } else if (names.some(nameHit)) {
      matched.push("name (partial)");
      score += 4;
    }
    if (exTax.length >= 6 && digits(v.tax_id) === exTax) {
      matched.push("tax ID");
      score += 5;
    } else if (!direct.includes(v)) {
      matched.push("shares tax ID with a matched record");
    }
    if (exPhone.length >= 10 && digits(v.phone_on_file) === exPhone) {
      matched.push("phone on file");
      score += 10;
    }
    const city = branchCity(v.branch);
    const cityHit = city !== "" && where.includes(city);
    if (cityHit) {
      matched.push(`branch city ${v.branch}`);
      score += 20;
    }
    const active = (v.status ?? "").toLowerCase() === "active";
    if (active) score += 100;
    return { v, matched, score, active, cityHit };
  });
  scored.sort((a, b) => b.score - a.score || a.v.vendor_id.localeCompare(b.v.vendor_id));

  const top = scored[0];
  if (!top) {
    return {
      status: "failed",
      summary: `No vendor record matches "${exName ?? "unknown vendor"}".`,
      flags: [
        {
          code: "VENDOR_NOT_FOUND",
          message: `Vendor "${exName ?? "unknown"}" is not in the vendor master.`,
        },
      ],
      vendor: null,
      details: {
        extracted_name: exName,
        candidates: [],
        why: "Searched vendor names, aliases, tax ID and phone on file — nothing matched.",
        bank: {
          invoice_last4: invoiceLast4,
          master_last4: null,
          master_bank: null,
          result: "not_checked",
        },
      },
    };
  }

  const chosen = top.v;
  const candidates: VendorCandidate[] = scored.map((s) => {
    const isChosen = s.v.vendor_id === chosen.vendor_id;
    let note: string;
    if (isChosen) {
      const reasons = [s.active ? "Active record" : "only matching record"];
      if (s.cityHit && scored.length > 1) reasons.push("branch city appears on the invoice");
      note = `Chosen — ${reasons.join("; ")}.`;
    } else if (!s.active) {
      note = "Not used — record is Inactive (stale duplicate).";
    } else if (!s.cityHit && top.cityHit) {
      note = `Not used — different branch (${s.v.branch ?? "unknown"}); the invoice address points to ${chosen.branch ?? "another branch"}.`;
    } else {
      note = "Not used — weaker match.";
    }
    return {
      vendor_id: s.v.vendor_id,
      vendor_name: s.v.vendor_name,
      branch: s.v.branch,
      status: s.v.status,
      matched_on: s.matched,
      chosen: isChosen,
      note,
    };
  });

  const flags: Flag[] = [];
  const masterLast4 = last4(chosen.remit_to_bank);
  let bankResult: "match" | "mismatch" | "not_checked" = "not_checked";
  if (invoiceLast4 && masterLast4) {
    bankResult = invoiceLast4 === masterLast4 ? "match" : "mismatch";
  }

  if (!top.active) {
    flags.push({
      code: "VENDOR_INACTIVE",
      message: `Only an Inactive vendor record (${chosen.vendor_id}) matches this invoice.`,
    });
  }
  if (bankResult === "mismatch") {
    flags.push({
      code: "BANK_MISMATCH",
      message: `Remit-to account ****${invoiceLast4} on the invoice does not match ****${masterLast4} on file for ${chosen.vendor_id}.`,
    });
  }
  const bankNotice = extraction.anomalies.find((a) => a.type === "BANK_CHANGE_NOTICE");
  if (bankNotice) {
    flags.push({
      code: "BANK_CHANGE_NOTICE",
      message: `The invoice announces changed banking details: ${bankNotice.description}`,
    });
  }

  const others = candidates.filter((c) => !c.chosen);
  const why =
    others.length === 0
      ? `${chosen.vendor_id} is the only vendor record matching "${exName ?? ""}".`
      : `${candidates.length} records considered. ${chosen.vendor_id} (${chosen.branch ?? "no branch"}) won: ${candidates[0]?.note.replace("Chosen — ", "") ?? ""} ${others
          .map((o) => `${o.vendor_id}: ${o.note}`)
          .join(" ")}`;

  const bankText =
    bankResult === "match"
      ? `Remit-to ****${invoiceLast4} matches the bank on file.`
      : bankResult === "mismatch"
        ? `Remit-to ****${invoiceLast4} does NOT match ****${masterLast4} on file.`
        : "No remit-to account on the invoice to compare.";

  const status: ResultStatus = flags.length > 0 ? "failed" : "passed";
  return {
    status,
    summary: `Matched ${chosen.vendor_id} ${chosen.vendor_name}${chosen.branch ? ` (${chosen.branch})` : ""}, ${chosen.status ?? "status unknown"}. ${bankText}`,
    flags,
    vendor: chosen,
    details: {
      extracted_name: exName,
      candidates,
      why,
      bank: {
        invoice_last4: invoiceLast4,
        master_last4: masterLast4,
        master_bank: chosen.remit_to_bank,
        result: bankResult,
      },
    },
  };
}

/* ------------------------------------------------------------------ */
/* Stage 5 — PO match                                                  */
/* ------------------------------------------------------------------ */

/** Hours named in a detention line, one entry per container. Falls back to the quantity. */
export function detentionHours(line: ExtractedLine): number[] {
  const found = [...line.description.matchAll(/(\d+(?:\.\d+)?)\s*(?:hrs?|hours?)\b/gi)]
    .map((m) => Number(m[1]))
    .filter((n) => Number.isFinite(n));
  if (found.length > 0) return found;
  return line.qty !== null ? [line.qty] : [];
}

function contractAllowance(
  line: ExtractedLine,
  rate: ContractRate,
): { allowed: number | null; note: string } {
  const perUnit = num(rate.rate);
  if (perUnit === null) {
    return { allowed: null, note: `Contract rate "${rate.rate ?? ""}" is not a fixed amount.` };
  }
  const free = num(/(\d+(?:\.\d+)?)/.exec(rate.free_time ?? "")?.[1]) ?? 0;
  if (line.charge_type === "DETENTION") {
    const hours = detentionHours(line);
    if (hours.length === 0) {
      return { allowed: null, note: "Could not read the detention hours from the line." };
    }
    const billable = hours.map((h) => Math.max(0, h - free));
    const allowed = round2(billable.reduce((s, h) => s + h, 0) * perUnit);
    const parts = hours.map((h) => `(${h} − ${free} free)`).join(" + ");
    return {
      allowed,
      note: `Contract: ${rate.free_time ?? "no free time"}; ${parts} = ${billable.reduce((s, h) => s + h, 0)} billable hrs × ${money(perUnit)} = ${money(allowed)}.`,
    };
  }
  if (line.qty === null) return { allowed: null, note: "No quantity on the line to price." };
  const allowed = round2(Math.max(0, line.qty - free) * perUnit);
  return {
    allowed,
    note: `Contract: ${Math.max(0, line.qty - free)} billable ${rate.uom ?? "units"} × ${money(perUnit)} = ${money(allowed)}.`,
  };
}

/** One line standing in for several invoice lines of the same charge type. */
function combineLines(first: ExtractedLine, lines: ExtractedLine[]): ExtractedLine {
  const unit = lines.every((l) => l.unit_price !== null && l.unit_price === first.unit_price)
    ? first.unit_price
    : null;
  const qty =
    unit !== null && lines.every((l) => l.qty !== null)
      ? round2(lines.reduce((s, l) => s + (l.qty ?? 0), 0))
      : null;
  return {
    ...first,
    description: lines.map((l) => l.description).join(" + "),
    qty,
    unit_price: unit,
    amount: lines.every((l) => l.amount === null)
      ? null
      : round2(lines.reduce((s, l) => s + (l.amount ?? 0), 0)),
    confidence: Math.min(...lines.map((l) => l.confidence)),
  };
}

/** A fully invoiced PO backs up a duplicate finding. */
export function poDuplicateEvidence(po: PoResult): string | null {
  const number = po.details.po?.po_number;
  return po.details.fully_invoiced && number
    ? `PO ${number} is already fully invoiced, so this work has most likely been billed before.`
    : null;
}

export function matchPO(
  extraction: Extraction,
  vendor: Vendor | null,
  po: PoHeader | null,
  poLines: PoLine[],
  contractRates: ContractRate[],
  settings: Settings,
): PoResult {
  const flags: Flag[] = [];
  const rows: PoMatchRow[] = [];
  const empty = (summary: string, flag: Flag): PoResult => ({
    status: "failed",
    summary,
    flags: [flag],
    short_pay_amount: 0,
    details: {
      po,
      rows: [],
      balance: { base_billed: 0, remaining_balance: null, result: "not_checked", note: "" },
      short_pay_amount: 0,
    },
  });

  if (!po) {
    const message = extraction.po_number
      ? `PO ${extraction.po_number} was not found in purchase orders.`
      : "No PO number on the invoice.";
    return empty(message, { code: "PO_NOT_FOUND", message });
  }
  if (vendor && po.vendor_id && po.vendor_id !== vendor.vendor_id) {
    const message = `PO ${po.po_number} belongs to ${po.vendor_id}, not ${vendor.vendor_id}.`;
    flags.push({ code: "PO_VENDOR_MISMATCH", message });
  }
  // A closed or used-up PO is not a mismatch: it is a sign the work was already billed.
  const balanceNow = num(po.remaining_balance);
  const fullyInvoiced =
    (po.status ?? "").toLowerCase().startsWith("closed") ||
    (balanceNow !== null && balanceNow <= 0.005);
  if (fullyInvoiced) {
    const message = `PO ${po.po_number} is already fully invoiced: ${money(num(po.invoiced_to_date))} of ${money(num(po.po_total))} billed, status ${po.status ?? "unknown"}.`;
    return {
      status: flags.length > 0 ? "failed" : "warning",
      summary: `PO already fully invoiced. ${[...flags.map((f) => f.message), message].join(" ")} Nothing is left to bill against it.`,
      flags: [...flags, { code: "PO_CLOSED", message }],
      short_pay_amount: 0,
      details: {
        po,
        rows: [],
        balance: {
          base_billed: 0,
          remaining_balance: balanceNow,
          result: "fail",
          note: "PO already fully invoiced — there is no remaining balance to bill against.",
        },
        short_pay_amount: 0,
        fully_invoiced: true,
      },
    };
  }

  const used = new Set<PoLine>();
  const pickPoLine = (line: ExtractedLine): PoLine | null => {
    const score = (p: PoLine) =>
      similarity(line.description, p.description) +
      (line.amount !== null && num(p.line_amount) === line.amount ? 1 : 0) +
      (line.unit_price !== null && num(p.unit_price) === line.unit_price ? 0.5 : 0);
    const best = (list: PoLine[]) =>
      list.reduce<PoLine | null>((b, p) => (b === null || score(p) > score(b) ? p : b), null);

    const sameType = poLines.filter((p) => p.charge_type === line.charge_type);
    const fresh = best(sameType.filter((p) => !used.has(p)));
    if (fresh) return fresh;
    // Same charge billed again on another line (split invoicing against one PO line).
    const reused = best(sameType);
    if (reused) return reused;
    // The reader may tag a charge differently from the PO; fall back to wording or exact amount.
    const loose = poLines.filter(
      (p) =>
        !used.has(p) &&
        (similarity(line.description, p.description) >= 0.5 ||
          (line.amount !== null && num(p.line_amount) === line.amount)),
    );
    return best(loose);
  };

  let baseBilled = 0;
  let acceptedOverage = 0;
  let shortPay = 0;

  // Itemised invoice lines against one bundled PO line: add them up and compare the total.
  const byType = new Map<string, ExtractedLine[]>();
  for (const l of extraction.line_items) {
    if (l.charge_type === "TAX") continue;
    byType.set(l.charge_type, [...(byType.get(l.charge_type) ?? []), l]);
  }
  const bundles = new Map<ExtractedLine, ExtractedLine[]>();
  const bundledAway = new Set<ExtractedLine>();
  for (const [type, lines] of byType) {
    const first = lines[0];
    if (!first || lines.length < 2) continue;
    if (poLines.filter((p) => p.charge_type === type).length !== 1) continue;
    bundles.set(first, lines);
    for (const l of lines.slice(1)) bundledAway.add(l);
  }

  for (const source of extraction.line_items) {
    if (bundledAway.has(source)) continue;
    const group = bundles.get(source);
    const line = group ? combineLines(source, group) : source;
    const amount = line.amount;
    const poLine = pickPoLine(line);

    if (line.charge_type === "TAX" && !poLine) {
      rows.push({
        invoice_description: line.description,
        invoice_amount: amount,
        po_description: null,
        po_amount: null,
        variance: null,
        rule: "Tax — checked for arithmetic only",
        result: "info",
        note: "Tax lines are validated in Controls, not against the PO.",
        allowed_amount: amount,
      });
      continue;
    }

    if (poLine) {
      used.add(poLine);
      const poAmount = num(poLine.line_amount) ?? 0;
      const poUnit = num(poLine.unit_price);
      const poQty = num(poLine.qty);
      const isFuel = line.charge_type === "FUEL_SURCHARGE";
      const partial =
        line.qty !== null &&
        poQty !== null &&
        line.qty < poQty &&
        line.unit_price !== null &&
        poUnit !== null;

      // Partial quantity on a split PO: price the unit, the balance check guards the total.
      const billed = partial ? (line.unit_price ?? 0) : (amount ?? 0);
      const expected = partial ? (poUnit ?? 0) : poAmount;
      const variance = round2(billed - expected);
      const tolerance = isFuel
        ? round2((settings.fuel_tolerance_pct / 100) * expected)
        : round2(
            Math.min((settings.price_tolerance_pct / 100) * expected, settings.price_tolerance_abs),
          );
      const ok = Math.abs(variance) <= tolerance + 0.005;
      const pct = expected !== 0 ? (variance / expected) * 100 : 0;
      const ruleName = isFuel
        ? `Fuel tolerance ${settings.fuel_tolerance_pct}% (±${money(tolerance)})`
        : `Price tolerance min(${settings.price_tolerance_pct}%, ${money(settings.price_tolerance_abs)}) (±${money(tolerance)})`;
      const unitNote = partial ? ` per ${poLine.uom ?? "unit"}, ${line.qty} of ${poQty} billed` : "";
      let note: string;
      if (variance === 0) note = `Exact match${unitNote}.`;
      else if (ok)
        note = `${variance > 0 ? "+" : ""}${money(variance)} (${pct > 0 ? "+" : ""}${pct.toFixed(1)}%)${unitNote} — within tolerance.`;
      else
        note = `${variance > 0 ? "+" : ""}${money(variance)} (${pct > 0 ? "+" : ""}${pct.toFixed(1)}%)${unitNote} — outside tolerance.`;

      rows.push({
        invoice_description: line.description,
        invoice_amount: amount,
        po_description: `Line ${poLine.line_no ?? "?"}: ${poLine.description ?? ""}`,
        po_amount: partial ? round2((poUnit ?? 0) * (line.qty ?? 0)) : poAmount,
        variance: partial ? round2((amount ?? 0) - (poUnit ?? 0) * (line.qty ?? 0)) : variance,
        rule: variance === 0 ? "Exact match" : ruleName,
        result: ok ? "pass" : "fail",
        note: group
          ? `${group.length} invoice lines bundled → PO line ${poLine.line_no ?? "?"}. ${note}`
          : note,
        allowed_amount: ok ? amount : null,
        ...(group
          ? { bundled: group.map((l) => ({ description: l.description, amount: l.amount })) }
          : {}),
      });
      baseBilled += amount ?? 0;
      if (ok && !partial && variance > 0) acceptedOverage += variance;
      if (!ok) {
        flags.push({
          code: "PRICE_VARIANCE",
          message: `"${line.description}" is ${money(Math.abs(variance))} ${variance > 0 ? "over" : "under"} the PO, outside tolerance.`,
        });
      }
      continue;
    }

    // Not on the PO: accessorials must be allowed by a contract rate.
    const rate = contractRates.find(
      (r) => r.vendor_id === vendor?.vendor_id && r.charge_type === line.charge_type,
    );
    if (!rate) {
      rows.push({
        invoice_description: line.description,
        invoice_amount: amount,
        po_description: null,
        po_amount: null,
        variance: null,
        rule: "Not on PO — no contract rate",
        result: "fail",
        note: "This charge is not on the PO and no contract rate allows it.",
        allowed_amount: 0,
      });
      flags.push({
        code: "NOT_ON_PO",
        message: `"${line.description}" (${money(amount)}) is not on the PO and not covered by a contract rate.`,
      });
      continue;
    }
    const { allowed, note } = contractAllowance(line, rate);
    if (allowed === null) {
      rows.push({
        invoice_description: line.description,
        invoice_amount: amount,
        po_description: `Contract rate: ${rate.rate ?? ""} / ${rate.uom ?? ""}`,
        po_amount: null,
        variance: null,
        rule: "Contract rate",
        result: "fail",
        note,
        allowed_amount: 0,
      });
      flags.push({
        code: "NOT_ON_PO",
        message: `"${line.description}" could not be priced against the contract. ${note}`,
      });
      continue;
    }
    const over = round2(Math.max(0, (amount ?? 0) - allowed));
    shortPay += over;
    rows.push({
      invoice_description: line.description,
      invoice_amount: amount,
      po_description: `Contract rate: ${money(num(rate.rate))} / ${rate.uom ?? ""}, ${rate.free_time ?? "no free time"}`,
      po_amount: allowed,
      variance: round2((amount ?? 0) - allowed),
      rule: "Contract allowance",
      result: over > 0 ? "warn" : "pass",
      note: over > 0 ? `${note} Billed ${money(amount)} → short-pay ${money(over)}.` : note,
      allowed_amount: round2(Math.min(amount ?? 0, allowed)),
    });
  }

  baseBilled = round2(baseBilled);
  shortPay = round2(shortPay);
  const remaining = num(po.remaining_balance);
  let balanceResult: "pass" | "fail" | "not_checked" = "not_checked";
  let balanceNote = "PO has no remaining balance recorded.";
  if (remaining !== null) {
    const over = round2(baseBilled - acceptedOverage - remaining);
    balanceResult = over <= 0.01 ? "pass" : "fail";
    const prior = num(po.invoiced_to_date) ?? 0;
    balanceNote =
      balanceResult === "pass"
        ? `PO-covered charges ${money(baseBilled)} fit the remaining balance ${money(remaining)}${acceptedOverage > 0 ? ` once the ${money(round2(acceptedOverage))} accepted within tolerance is allowed for` : ""}${prior > 0 ? ` (PO ${money(num(po.po_total))}, ${money(prior)} already billed)` : ""}.`
        : `PO-covered charges ${money(baseBilled)} exceed the remaining balance ${money(remaining)} by ${money(over)}.`;
    if (balanceResult === "fail") {
      flags.push({ code: "OVER_PO_BALANCE", message: balanceNote });
    }
  }
  if (shortPay > 0) {
    flags.push({
      code: "SHORT_PAY",
      message: `Accessorial charges exceed the contract allowance by ${money(shortPay)}.`,
    });
  }

  const blocking = flags.filter((f) => f.code !== "SHORT_PAY");
  const status: ResultStatus = blocking.length > 0 ? "failed" : shortPay > 0 ? "warning" : "passed";
  const matched = rows.filter((r) => r.result === "pass").length;
  const summary =
    status === "failed"
      ? `PO ${po.po_number}: ${blocking.map((f) => f.message).join(" ")}`
      : status === "warning"
        ? `PO ${po.po_number}: base charges match. Accessorials over contract by ${money(shortPay)} — short-pay recommended. ${balanceNote}`
        : `PO ${po.po_number}: ${matched} of ${rows.length} lines within tolerance. ${balanceNote}`;

  return {
    status,
    summary,
    flags,
    short_pay_amount: shortPay,
    details: {
      po,
      rows,
      balance: {
        base_billed: baseBilled,
        remaining_balance: remaining,
        result: balanceResult,
        note: balanceNote,
      },
      short_pay_amount: shortPay,
      fully_invoiced: false,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Stage 6 — Duplicate check                                           */
/* ------------------------------------------------------------------ */

export function checkDuplicates(
  extraction: Extraction,
  vendor: Vendor | null,
  vendors: Vendor[],
  prior: PriorInvoice[],
  poEvidence: string | null = null,
): DuplicateResult {
  const normalized = normalizeInvoiceNumber(extraction.invoice_number);
  const history = prior.filter((p) => p.source === "history");
  const runs = prior.filter((p) => p.source === "run");

  if (!vendor) {
    return {
      status: "warning",
      summary: "Duplicate check could not be scoped — no vendor was resolved.",
      flags: [],
      details: {
        normalized_number: normalized || null,
        vendor_scope: [],
        checked_history: 0,
        checked_runs: 0,
        matches: [],
        same_number_other_vendor: [],
        supporting_evidence: poEvidence ? [poEvidence] : [],
      },
    };
  }

  const tax = digits(vendor.tax_id);
  const scope = vendors
    .filter((v) => v.vendor_id === vendor.vendor_id || (tax.length >= 6 && digits(v.tax_id) === tax))
    .map((v) => v.vendor_id);
  const inScope = (p: PriorInvoice) => p.vendor_id !== null && scope.includes(p.vendor_id);
  const scoped = prior.filter(inScope);

  const matches: DuplicateMatch[] = [];
  for (const p of scoped) {
    const sameNumber = normalized !== "" && normalizeInvoiceNumber(p.invoice_number) === normalized;
    const gap = daysBetween(extraction.invoice_date, p.invoice_date);
    const sameTotal =
      extraction.total !== null &&
      p.invoice_total !== null &&
      Math.abs(Number(p.invoice_total) - extraction.total) < 0.01;
    const fuzzy = sameTotal && gap !== null && gap <= 30;
    if (!sameNumber && !fuzzy) continue;
    const reason = sameNumber
      ? `Same invoice number once formatting is removed (${p.invoice_number ?? ""} → ${normalized})${sameTotal ? ` and same total ${money(extraction.total)}` : ""}.`
      : `Same vendor, same total ${money(extraction.total)} and invoice dates ${Math.round(gap ?? 0)} days apart.`;
    matches.push({ ...p, reason });
  }

  const sameNumberOtherVendor: DuplicateMatch[] = prior
    .filter(
      (p) => !inScope(p) && normalized !== "" && normalizeInvoiceNumber(p.invoice_number) === normalized,
    )
    .map((p) => ({
      ...p,
      reason: `Same number, different vendor (${p.vendor_id ?? "unknown"}) — not a duplicate.`,
    }));

  const checkedHistory = history.filter(inScope).length;
  const checkedRuns = runs.filter(inScope).length;
  const checkedText = `Checked ${checkedHistory} prior invoice${checkedHistory === 1 ? "" : "s"} and ${checkedRuns} earlier run${checkedRuns === 1 ? "" : "s"} for ${vendor.vendor_id}`;

  const flags: Flag[] = [];
  let summary: string;
  const first = matches[0];
  if (first) {
    const where =
      first.source === "history" ? "payment history" : "an invoice already processed here";
    const state = `${first.status ?? "on record"}${first.paid_date ? ` ${shortDate(first.paid_date)}` : ""}`;
    summary = `${checkedText} — match found: ${first.invoice_number ?? ""} (${state}) in ${where}.`;
    flags.push({
      code: "DUPLICATE",
      message: `Invoice ${extraction.invoice_number ?? ""} duplicates ${first.invoice_number ?? ""} (${state}). ${first.reason}${poEvidence ? ` ${poEvidence}` : ""}`,
    });
    if (poEvidence) summary += ` Supporting evidence: ${poEvidence}`;
  } else {
    summary = `${checkedText} — no duplicate.`;
    const other = sameNumberOtherVendor[0];
    if (other) {
      const name = vendors.find((v) => v.vendor_id === other.vendor_id)?.vendor_name;
      summary += ` Invoice # ${extraction.invoice_number ?? ""} also exists for ${other.vendor_id ?? "another vendor"}${name ? ` (${name})` : ""} — a different vendor, so it is not a duplicate.`;
    }
    if (poEvidence) summary += ` Note: ${poEvidence} No matching earlier invoice was found.`;
  }

  return {
    status: matches.length > 0 ? "failed" : "passed",
    summary,
    flags,
    details: {
      normalized_number: normalized || null,
      vendor_scope: scope,
      checked_history: checkedHistory,
      checked_runs: checkedRuns,
      matches,
      same_number_other_vendor: sameNumberOtherVendor,
      supporting_evidence: poEvidence ? [poEvidence] : [],
    },
  };
}

/* ------------------------------------------------------------------ */
/* Stage 7 — Controls & risk                                           */
/* ------------------------------------------------------------------ */

const FIELD_LABELS: Record<keyof Extraction["field_confidence"], string> = {
  vendor: "vendor",
  invoice_number: "invoice number",
  invoice_date: "invoice date",
  po_number: "PO number",
  total: "total",
  line_items: "line items",
};

export function runControls(
  extraction: Extraction,
  isScanned: boolean,
  settings: Settings,
): ControlsResult {
  const flags: Flag[] = [];
  const controls: ControlCheck[] = [];
  const total = extraction.total;

  // 1. High value
  const high = total !== null && total > settings.high_value_threshold;
  controls.push({
    name: "High-value threshold",
    explain: `Invoices over ${money(settings.high_value_threshold)} always need a controller's approval, even when everything matches.`,
    result: high ? "fail" : "pass",
    detail: high
      ? `${money(total)} is over the ${money(settings.high_value_threshold)} threshold.`
      : `${money(total)} is within the ${money(settings.high_value_threshold)} threshold.`,
  });
  if (high) {
    flags.push({
      code: "HIGH_VALUE",
      message: `Total ${money(total)} exceeds the ${money(settings.high_value_threshold)} high-value threshold.`,
    });
  }

  // 2. Reading confidence
  const weakFields = (
    Object.keys(FIELD_LABELS) as (keyof Extraction["field_confidence"])[]
  ).filter((k) => (extraction.field_confidence[k] ?? 0) < settings.min_confidence);
  const weakLines = isScanned
    ? extraction.line_items.filter((l) => l.confidence < settings.min_confidence)
    : [];
  const lowConfidence = weakFields.length > 0 || weakLines.length > 0;
  const weakText = [
    ...weakFields.map(
      (k) => `${FIELD_LABELS[k]} ${(extraction.field_confidence[k] ?? 0).toFixed(2)}`,
    ),
    ...weakLines.map((l) => `line "${l.description}" ${l.confidence.toFixed(2)}`),
  ].join(", ");
  controls.push({
    name: "Reading confidence",
    explain: `Every key field must be read with at least ${settings.min_confidence.toFixed(2)} confidence. Scanned documents are held to the same bar on every line.`,
    result: lowConfidence ? "fail" : "pass",
    detail: lowConfidence
      ? `Below ${settings.min_confidence.toFixed(2)}: ${weakText}.`
      : `All fields at or above ${settings.min_confidence.toFixed(2)}${isScanned ? " (scanned document, lines checked too)" : ""}.`,
  });
  if (lowConfidence) {
    flags.push({ code: "LOW_CONFIDENCE", message: `Low reading confidence: ${weakText}.` });
  }

  // 3. Alterations and serious anomalies
  const handwritten = extraction.anomalies.filter((a) => a.type === "HANDWRITTEN_ALTERATION");
  const handledElsewhere = new Set(["BANK_CHANGE_NOTICE", "REISSUE_OR_SECOND_NOTICE"]);
  const serious = extraction.anomalies.filter(
    (a) =>
      a.severity === "high" &&
      a.type !== "HANDWRITTEN_ALTERATION" &&
      !handledElsewhere.has(a.type),
  );
  const docFail = handwritten.length > 0 || serious.length > 0;
  controls.push({
    name: "Alterations & anomalies",
    explain:
      "Handwritten changes, stamps over amounts and other serious marks need a person to look at the document.",
    result: docFail ? "fail" : "pass",
    detail: docFail
      ? [...handwritten, ...serious].map((a) => a.description).join(" ")
      : extraction.anomalies.length === 0
        ? "No anomalies on the document."
        : `${extraction.anomalies.length} note(s), none requiring document review here.`,
  });
  for (const a of handwritten) {
    flags.push({ code: "HANDWRITTEN_ALTERATION", message: `Handwritten alteration: ${a.description}` });
  }
  for (const a of serious) {
    flags.push({ code: "HIGH_SEVERITY_ANOMALY", message: `${a.type}: ${a.description}` });
  }

  // 4. Totals reconcile
  const charges = extraction.line_items.filter((l) => l.charge_type !== "TAX");
  const taxLines = extraction.line_items.filter((l) => l.charge_type === "TAX");
  const lineSum = round2(charges.reduce((s, l) => s + (l.amount ?? 0), 0));
  const tax = taxLines.length > 0 ? round2(taxLines.reduce((s, l) => s + (l.amount ?? 0), 0)) : (extraction.tax ?? 0);
  const expected = round2(lineSum + tax);
  const reconciles = total !== null && Math.abs(expected - total) <= 0.05;
  controls.push({
    name: "Totals reconcile",
    explain: "The line amounts plus tax must add up to the invoice total, within 5 cents.",
    result: reconciles ? "pass" : "fail",
    detail:
      total === null
        ? "No total could be read from the invoice."
        : reconciles
          ? `Lines ${money(lineSum)} + tax ${money(tax)} = ${money(expected)}, matching the total.`
          : `Lines ${money(lineSum)} + tax ${money(tax)} = ${money(expected)}, but the invoice total is ${money(total)}.`,
  });
  if (total !== null && !reconciles) {
    flags.push({
      code: "TOTALS_MISMATCH",
      message: `Lines plus tax come to ${money(expected)} but the invoice total is ${money(total)}.`,
    });
  }

  // 5. Required fields
  const missing = [
    extraction.invoice_number ? null : "invoice number",
    total === null ? "total" : null,
  ].filter((m): m is string => m !== null);
  controls.push({
    name: "Required fields",
    explain: "An invoice needs at least an invoice number and a total to be paid.",
    result: missing.length > 0 ? "fail" : "pass",
    detail: missing.length > 0 ? `Missing: ${missing.join(", ")}.` : "Invoice number and total are present.",
  });
  if (missing.length > 0) {
    flags.push({ code: "MISSING_FIELD", message: `Missing ${missing.join(" and ")}.` });
  }

  const failed = controls.filter((c) => c.result === "fail");
  const onlyHighValue = failed.length === 1 && high;
  const status: ResultStatus = failed.length === 0 ? "passed" : onlyHighValue ? "warning" : "failed";
  return {
    status,
    summary:
      failed.length === 0
        ? `All ${controls.length} controls passed.`
        : `${controls.length - failed.length} of ${controls.length} controls passed. Flagged: ${failed.map((c) => c.name).join(", ")}.`,
    flags,
    details: { controls },
  };
}

/* ------------------------------------------------------------------ */
/* Stage 8 — Decision                                                  */
/* ------------------------------------------------------------------ */

export const DECISION_PRIORITY = [
  { code: "HOLD_DUPLICATE", label: "Hold – Duplicate" },
  { code: "HOLD_VENDOR_VERIFICATION", label: "Hold – Vendor / payment risk" },
  { code: "ROUTE_SPECIALIST", label: "Route – Specialist review" },
  { code: "ROUTE_CONTROLLER", label: "Route – Controller approval" },
  { code: "APPROVE_SHORT_PAY", label: "Approve with short-pay" },
  { code: "AUTO_APPROVE", label: "Auto-approve" },
] as const;

export function decide(input: {
  extraction: Extraction;
  vendor: VendorResult;
  po: PoResult;
  duplicate: DuplicateResult;
  controls: ControlsResult;
}): Decision {
  const { extraction, vendor, po, duplicate, controls } = input;
  const flags = [...duplicate.flags, ...vendor.flags, ...controls.flags, ...po.flags];
  const has = (...codes: Flag["code"][]) => flags.some((f) => codes.includes(f.code));
  const total = extraction.total;
  const vendorName = vendor.vendor?.vendor_name ?? extraction.vendor.name ?? "the vendor";
  const phone = vendor.vendor?.phone_on_file;
  const base = { invoice_total: total, flags };

  if (has("DUPLICATE")) {
    const m = duplicate.details.matches[0];
    const state = m ? `${m.status ?? "on record"}${m.paid_date ? ` on ${shortDate(m.paid_date)}` : ""}` : "";
    return {
      ...base,
      decision: "HOLD_DUPLICATE",
      decision_label: "Hold – Possible duplicate",
      assigned_queue: "AP Clerk",
      approved_amount: 0,
      rule: "Priority 1: a duplicate always stops payment.",
      next_action: `Do not pay. Notify ${vendorName} that invoice ${m?.invoice_number ?? extraction.invoice_number ?? ""} is already ${state.toLowerCase() || "on record"}, and close this copy.`,
    };
  }
  if (has("BANK_MISMATCH", "BANK_CHANGE_NOTICE", "VENDOR_INACTIVE", "VENDOR_NOT_FOUND")) {
    const bank = has("BANK_MISMATCH", "BANK_CHANGE_NOTICE");
    return {
      ...base,
      decision: "HOLD_VENDOR_VERIFICATION",
      decision_label: "Hold – Vendor verification",
      assigned_queue: "Vendor Management",
      approved_amount: 0,
      rule: "Priority 2: bank changes and vendor record problems block payment.",
      next_action: bank
        ? `Payment blocked. Call the vendor on the number on file${phone ? ` ${phone}` : ""} to verify the bank change. Do not use contact details on the invoice.`
        : has("VENDOR_INACTIVE")
          ? `Payment blocked. Ask Vendor Management to confirm whether ${vendorName} should be reactivated before this invoice is paid.`
          : `Payment blocked. Ask Vendor Management to set up or identify the vendor "${extraction.vendor.name ?? "unknown"}" before this invoice is processed.`,
    };
  }
  if (has("LOW_CONFIDENCE", "HANDWRITTEN_ALTERATION", "TOTALS_MISMATCH", "HIGH_SEVERITY_ANOMALY", "MISSING_FIELD")) {
    return {
      ...base,
      decision: "ROUTE_SPECIALIST",
      decision_label: "Route – Specialist review",
      assigned_queue: "Doc Specialist",
      approved_amount: 0,
      rule: "Priority 3: documents that are unclear, altered or don't add up need a person.",
      next_action:
        "Send to a document specialist to check the original against the flagged fields and confirm the correct amounts before any payment.",
    };
  }
  if (has("PO_NOT_FOUND", "PO_VENDOR_MISMATCH", "PO_CLOSED", "PRICE_VARIANCE", "NOT_ON_PO", "OVER_PO_BALANCE")) {
    return {
      ...base,
      decision: "ROUTE_SPECIALIST",
      decision_label: "Route – AP Clerk review (PO exception)",
      assigned_queue: "AP Clerk",
      approved_amount: 0,
      rule: "Priority 3: the invoice does not match its purchase order.",
      next_action: has("PO_CLOSED")
        ? "The purchase order has nothing left to bill. Confirm with the requester whether this is new work that needs a new PO, or return the invoice to the vendor."
        : "Review the PO match exceptions with the requester and either correct the PO or return the invoice to the vendor.",
    };
  }
  if (has("HIGH_VALUE")) {
    return {
      ...base,
      decision: "ROUTE_CONTROLLER",
      decision_label: "Route – Controller approval",
      assigned_queue: "Controller",
      approved_amount: 0,
      rule: "Priority 4: high-value invoices always need a controller, even when perfect.",
      next_action: `Send to the Controller for approval of ${money(total)}. All checks passed; this is required only because of the amount.`,
    };
  }
  if (has("SHORT_PAY")) {
    const approved = round2((total ?? 0) - po.short_pay_amount);
    return {
      ...base,
      decision: "APPROVE_SHORT_PAY",
      decision_label: "Approve with short-pay",
      assigned_queue: "AP Clerk",
      approved_amount: approved,
      rule: "Priority 5: pay what the contract allows and dispute the rest.",
      next_action: `Pay ${money(approved)} and send ${vendorName} a dispute notice for ${money(po.short_pay_amount)} billed above the contract allowance.`,
    };
  }
  return {
    ...base,
    decision: "AUTO_APPROVE",
    decision_label: "Auto-approved",
    assigned_queue: "None",
    approved_amount: round2(total ?? 0),
    rule: "Priority 6: every check passed.",
    next_action: `No action needed. ${money(total)} is released for payment on ${vendor.vendor?.payment_terms ?? extraction.payment_terms ?? "standard"} terms.`,
  };
}

/** Plain-English fallback used when the AI explanation is unavailable. */
export function fallbackReasoning(decision: Decision, summaries: string[]): string {
  const lead = `${decision.decision_label}. ${decision.rule}`;
  const flagText =
    decision.flags.length > 0 ? ` ${decision.flags.map((f) => f.message).join(" ")}` : "";
  return `${lead}${flagText} ${summaries.join(" ")}`.trim();
}

/* ------------------------------------------------------------------ */
/* Decision card wording                                               */
/* ------------------------------------------------------------------ */

/** What the amount on a decision means: paid, waiting or held. */
export function paymentStatus(
  decision: string | null,
  approvedAmount: number | null,
  invoiceTotal: number | null,
): { label: string; amount: string; sub: string | null } {
  if (decision?.startsWith("HOLD")) {
    return { label: "Payment on hold", amount: money(invoiceTotal), sub: "Nothing is paid until this is cleared" };
  }
  if (decision?.startsWith("ROUTE")) {
    return { label: "Awaiting approval", amount: money(invoiceTotal), sub: "Nothing is paid until a reviewer approves" };
  }
  if (decision === "APPROVE_SHORT_PAY") {
    return { label: "Approved to pay", amount: money(approvedAmount), sub: `of ${money(invoiceTotal)} invoiced` };
  }
  return { label: "Approved to pay", amount: money(approvedAmount), sub: null };
}

/* ------------------------------------------------------------------ */
/* Reviewer actions                                                    */
/* ------------------------------------------------------------------ */

export const REVIEW_ACTIONS: { action: ReviewAction; label: string; past: string; help: string }[] = [
  { action: "approve", label: "Approve", past: "approved", help: "Accept the recommendation and release the payment." },
  { action: "approve_adjusted", label: "Approve adjusted amount", past: "approved an adjusted amount", help: "Release a different amount from the one recommended." },
  { action: "reject", label: "Reject / return to vendor", past: "rejected and returned to vendor", help: "Pay nothing and send the invoice back to the vendor." },
  { action: "override", label: "Override", past: "overrode the decision", help: "Release the full invoice despite the flags. A note is required." },
];

interface ReviewableRun {
  decision: string | null;
  invoice_total: number | null;
  approved_amount: number | null;
}

/** The actions a reviewer may take on this run. A held payment is never released by a plain approve. */
export function availableReviewActions(run: ReviewableRun): ReviewAction[] {
  const hasTotal = run.invoice_total !== null && Number(run.invoice_total) > 0;
  const canApprove = hasTotal && run.decision !== null && !run.decision.startsWith("HOLD");
  return REVIEW_ACTIONS.map((a) => a.action).filter((a) =>
    a === "approve" ? canApprove : a === "override" ? hasTotal : true,
  );
}

export function reviewOutcome(
  run: ReviewableRun,
  input: { action: ReviewAction; amount?: number | null | undefined; note?: string | null | undefined },
): { ok: true; approved_amount: number } | { ok: false; error: string } {
  const total = run.invoice_total === null ? null : Number(run.invoice_total);
  const note = (input.note ?? "").trim();
  if (!availableReviewActions(run).includes(input.action)) {
    return {
      ok: false,
      error:
        input.action === "approve" && run.decision?.startsWith("HOLD")
          ? "A held payment can only be released with an override and a note."
          : "This invoice has no total to release. Enter the amount to pay instead.",
    };
  }
  switch (input.action) {
    case "approve":
      return {
        ok: true,
        approved_amount: round2(
          run.decision === "APPROVE_SHORT_PAY" ? Number(run.approved_amount ?? 0) : (total ?? 0),
        ),
      };
    case "approve_adjusted": {
      const amount = Number(input.amount);
      if (input.amount === null || input.amount === undefined || !Number.isFinite(amount) || amount <= 0) {
        return { ok: false, error: "Enter the amount to pay, greater than zero." };
      }
      if (total !== null && amount > total + 0.005) {
        return { ok: false, error: `The adjusted amount cannot be more than the invoice total of ${money(total)}.` };
      }
      return { ok: true, approved_amount: round2(amount) };
    }
    case "reject":
      return { ok: true, approved_amount: 0 };
    case "override":
      if (!note) return { ok: false, error: "An override needs a note explaining why." };
      return { ok: true, approved_amount: round2(total ?? 0) };
  }
}
