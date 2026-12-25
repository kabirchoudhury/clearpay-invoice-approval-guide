import { describe, expect, it } from "vitest";
import {
  availableReviewActions,
  checkDuplicates,
  decide,
  matchPO,
  normalizeInvoiceNumber,
  paymentStatus,
  poDuplicateEvidence,
  reviewOutcome,
  resolveVendor,
  runControls,
} from "@/lib/ap/rules";
import {
  DEFAULT_SETTINGS,
  type ContractRate,
  type ExtractedLine,
  type Extraction,
  type PoHeader,
  type PoLine,
  type PriorInvoice,
  type Settings,
  type Vendor,
} from "@/lib/ap/types";

// Master data from the build kit's seed.sql.
const v = (
  vendor_id: string,
  vendor_name: string,
  aliases: string | null,
  branch: string,
  status: string,
  remit_to_bank: string,
  payment_terms: string,
  tax_id: string,
  phone_on_file: string,
): Vendor => ({ vendor_id, vendor_name, aliases, branch, category: null, status, remit_to_bank, payment_terms, tax_id, phone_on_file });

const vendors: Vendor[] = [
  v("V-10021", "Ridgeline Carriers LLC", "Ridgeline Carriers|Ridgeline Carriers L.L.C.", "Dallas TX (HQ)", "Active", "First Horizon ****5512", "Net 30", "75-3318842", "(214) 555-0182"),
  v("V-10090", "Ridgeline Carriers", null, "Dallas TX", "Inactive", "Comerica ****0071", "Net 30", "75-3318842", "(214) 555-0182"),
  v("V-10047", "Apex Fleet Maintenance Inc.", "Apex Fleet Maint.|Apex Fleet", "Columbus OH", "Active", "Huntington ****3306", "Net 30", "31-1820457", "(614) 555-0119"),
  v("V-10052", "Harborview Terminal Operators", "Harborview Terminals|HTO", "Long Beach CA", "Active", "Wells Fargo ****8820", "Net 30", "95-4471209", "(562) 555-0167"),
  v("V-10063", "Crossborder Customs Brokerage Inc.", "Crossborder Customs|CCB Laredo", "Laredo TX", "Active", "IBC Bank ****1186", "Net 15", "74-2561930", "(956) 555-0133"),
  v("V-10064", "Crossborder Customs Brokerage Inc.", "Crossborder Customs - El Paso|CCB El Paso", "El Paso TX", "Active", "IBC Bank ****2417", "Net 15", "74-2561930", "(915) 555-0158"),
  v("V-10071", "Summit Warehousing Group", "Summit Warehousing|Summit WHG", "Indianapolis IN", "Active", "PNC ****6623", "Net 45", "35-2098341", "(317) 555-0190"),
  v("V-10088", "Great Lakes Intermodal Rail", "GLIR|Great Lakes Intermodal", "Chicago IL", "Active", "BMO ****4409", "Net 30", "36-4419028", "(312) 555-0176"),
];

const po = (po_number: string, vendor_id: string, po_total: number, invoiced: number): PoHeader => ({
  po_number, vendor_id, po_date: null, description: null, po_total, invoiced_to_date: invoiced,
  remaining_balance: po_total - invoiced, status: invoiced > 0 ? "Partially Invoiced" : "Open", requester: null, currency: "USD",
});
const pl = (po_number: string, line_no: number, description: string, charge_type: string, qty: number, uom: string, unit_price: number, line_amount: number): PoLine =>
  ({ po_number, line_no, description, charge_type, qty, uom, unit_price, line_amount });

const pos: Record<string, { header: PoHeader; lines: PoLine[] }> = {
  "4500018231": { header: po("4500018231", "V-10021", 4305, 0), lines: [
    pl("4500018231", 1, "FTL dry van linehaul Dallas TX -> Memphis TN (Load 778120)", "LINEHAUL", 1, "LOAD", 3850, 3850),
    pl("4500018231", 2, "Fuel surcharge (estimate, DOE index)", "FUEL_SURCHARGE", 1, "LOAD", 455, 455),
  ] },
  "4500018245": { header: po("4500018245", "V-10088", 7800, 3900), lines: [
    pl("4500018245", 1, "Intermodal rail 53' container Chicago IL -> Kansas City MO", "LINEHAUL", 4, "CNTR", 1950, 7800),
  ] },
  "4500018260": { header: po("4500018260", "V-10071", 3240, 0), lines: [
    pl("4500018260", 1, "Pallet storage - December 2026", "STORAGE", 120, "PLT", 18.5, 2220),
    pl("4500018260", 2, "Handling in/out", "HANDLING", 240, "PLT", 4.25, 1020),
  ] },
  "4500018270": { header: po("4500018270", "V-10052", 28640, 0), lines: [
    pl("4500018270", 1, "Terminal handling charge (THC)", "TERMINAL", 40, "CNTR", 385, 15400),
    pl("4500018270", 2, "Demurrage", "DEMURRAGE", 52, "CNTR-DAY", 165, 8580),
    pl("4500018270", 3, "Chassis usage", "CHASSIS", 66, "DAY", 45, 2970),
    pl("4500018270", 4, "Security / ISPS fee", "SECURITY", 40, "CNTR", 42.25, 1690),
  ] },
  "4500018252": { header: po("4500018252", "V-10047", 2142.1, 0), lines: [
    pl("4500018252", 1, "Brake system service - Tractor Unit 4471 (parts)", "PARTS", 1, "JOB", 1284.6, 1284.6),
    pl("4500018252", 2, "Labor - brake service", "LABOR", 6.5, "HR", 125, 812.5),
    pl("4500018252", 3, "Shop supplies", "SUPPLIES", 1, "EA", 45, 45),
  ] },
  "4500017955": { header: { ...po("4500017955", "V-10021", 4105, 4105), status: "Closed" }, lines: [] },
  "4500018281": { header: po("4500018281", "V-10064", 4907.4, 0), lines: [
    pl("4500018281", 1, "Customs entry filing (Entry 7NM-3309124)", "BROKERAGE", 1, "EA", 175, 175),
    pl("4500018281", 2, "ISF filing", "BROKERAGE", 1, "EA", 35, 35),
    pl("4500018281", 3, "Single transaction bond", "BOND", 1, "EA", 85, 85),
    pl("4500018281", 4, "Duties & taxes advanced (pass-through)", "DISBURSEMENT", 1, "EA", 4612.4, 4612.4),
  ] },
};

const rates: ContractRate[] = [
  { vendor_id: "V-10088", charge_type: "DETENTION", rate: "75.00", uom: "HR", free_time: "2 free hours per container", rule: null },
  { vendor_id: "V-10021", charge_type: "DETENTION", rate: "60.00", uom: "HR", free_time: "2 free hours per load", rule: null },
  { vendor_id: "V-10021", charge_type: "FUEL_SURCHARGE", rate: "DOE index", uom: "%", free_time: null, rule: null },
  { vendor_id: "V-10052", charge_type: "DEMURRAGE", rate: "165.00", uom: "CNTR-DAY", free_time: "4 free days", rule: null },
];

const h = (vendor_id: string, invoice_number: string, invoice_date: string, invoice_total: number, status: string, paid_date: string | null): PriorInvoice =>
  ({ source: "history", vendor_id, invoice_number, invoice_date, invoice_total, status, paid_date });
const history: PriorInvoice[] = [
  h("V-10021", "RC-24-8790", "2026-11-14", 4105, "Paid", "2026-12-12"),
  h("V-10047", "10427", "2026-11-03", 1876.4, "Paid", "2026-12-01"),
  h("V-10088", "GLIR-54870", "2026-12-01", 3900, "Approved - Scheduled", null),
  h("V-10052", "HTO-2026-1102", "2026-10-30", 19455, "Paid", "2026-11-28"),
];

const line = (description: string, charge_type: ExtractedLine["charge_type"], qty: number, uom: string, unit_price: number, amount: number): ExtractedLine =>
  ({ description, charge_type, qty, uom, unit_price, amount, confidence: 0.99 });

function invoice(p: {
  vendor: string; address: string; phone: string; last4: string; number: string; date: string;
  po: string; lines: ExtractedLine[]; total: number; anomalies?: Extraction["anomalies"];
}): Extraction {
  return {
    document_quality: { is_scanned: false, issues: [] },
    vendor: { name: p.vendor, address: p.address, phone: p.phone, tax_id: null, remit_to_bank_name: null, remit_to_account_last4: p.last4 },
    invoice_number: p.number, invoice_date: p.date, po_number: p.po, currency: "USD", payment_terms: null,
    line_items: p.lines, subtotal: p.total, tax: 0, total: p.total, anomalies: p.anomalies ?? [],
    field_confidence: { vendor: 0.99, invoice_number: 0.99, invoice_date: 0.99, po_number: 0.99, total: 0.99, line_items: 0.99 },
    source_snippets: { invoice_number: p.number, po_number: p.po, total: String(p.total) },
  };
}

function run(ex: Extraction, opts: { prior?: PriorInvoice[]; settings?: Settings } = {}) {
  const settings = opts.settings ?? DEFAULT_SETTINGS;
  const vendor = resolveVendor(ex, vendors);
  const p = pos[ex.po_number ?? ""];
  const poResult = matchPO(ex, vendor.vendor, p?.header ?? null, p?.lines ?? [], rates, settings);
  const duplicate = checkDuplicates(ex, vendor.vendor, vendors, opts.prior ?? history, poDuplicateEvidence(poResult));
  const controls = runControls(ex, false, settings);
  return { vendor, po: poResult, duplicate, controls, decision: decide({ extraction: ex, vendor, po: poResult, duplicate, controls }) };
}

const inv01 = invoice({
  vendor: "Ridgeline Carriers LLC", address: "4820 Industrial Blvd, Dallas TX 75207", phone: "(214) 555-0182", last4: "5512",
  number: "RC-24-8812", date: "2026-12-10", po: "4500018231", total: 4312,
  lines: [
    line("FTL Dry Van Linehaul - Dallas TX to Memphis TN", "LINEHAUL", 1, "LOAD", 3850, 3850),
    line("Fuel Surcharge (DOE wk 49: 12.0%)", "FUEL_SURCHARGE", 1, "LOAD", 462, 462),
  ],
});

describe("ClearPay AP rules engine — build kit scenarios", () => {
  it("01 clean carrier invoice auto-approves for $4,312", () => {
    const r = run(inv01);
    expect(r.vendor.vendor?.vendor_id).toBe("V-10021"); // active record, not the inactive V-10090
    expect(r.po.status).toBe("passed"); // fuel +$7 (+1.5%) is inside the 5% fuel tolerance
    expect(r.decision.decision).toBe("AUTO_APPROVE");
    expect(r.decision.approved_amount).toBe(4312);
    expect(r.decision.assigned_queue).toBe("None");
  });

  it("01 run a second time is held as a duplicate of the first run", () => {
    const prior: PriorInvoice[] = [...history, { source: "run", vendor_id: "V-10021", invoice_number: "RC-24-8812", invoice_date: "2026-12-10", invoice_total: 4312, status: "Auto-approved", paid_date: null }];
    expect(run(inv01, { prior }).decision.decision).toBe("HOLD_DUPLICATE");
  });

  it("fuel surcharge over the 5% tolerance does not auto-approve", () => {
    const ex = { ...inv01, total: 4350, subtotal: 4350, line_items: [inv01.line_items[0]!, line("Fuel Surcharge", "FUEL_SURCHARGE", 1, "LOAD", 500, 500)] };
    const r = run(ex);
    expect(r.po.flags.map((f) => f.code)).toContain("PRICE_VARIANCE");
    expect(r.decision.decision).not.toBe("AUTO_APPROVE");
  });

  it("02 same invoice number from a different vendor is not a duplicate", () => {
    const r = run(invoice({
      vendor: "Summit Warehousing Group", address: "9100 Distribution Pkwy, Indianapolis IN 46241", phone: "(317) 555-0190", last4: "6623",
      number: "10427", date: "2026-12-12", po: "4500018260", total: 3240,
      lines: [line("Pallet storage - December 2026 (Indianapolis DC)", "STORAGE", 120, "PLT", 18.5, 2220), line("Handling in/out", "HANDLING", 240, "PLT", 4.25, 1020)],
    }));
    expect(r.duplicate.details.same_number_other_vendor[0]?.vendor_id).toBe("V-10047");
    expect(r.decision.decision).toBe("AUTO_APPROVE");
  });

  it("03 split PO with detention approves $4,200 and disputes $300", () => {
    const r = run(invoice({
      vendor: "GREAT LAKES INTERMODAL RAIL", address: "2300 S Western Ave, Chicago IL 60608", phone: "(312) 555-0176", last4: "4409",
      number: "GLIR-55031", date: "2026-12-14", po: "4500018245", total: 4500,
      lines: [
        line("Intermodal rail 53' container CHI -> KC (MRSU 447120)", "LINEHAUL", 1, "CNTR", 1950, 1950),
        line("Intermodal rail 53' container CHI -> KC (TGHU 882051)", "LINEHAUL", 1, "CNTR", 1950, 1950),
        line("Detention - MRSU 447120 (5.0 hrs)", "DETENTION", 5, "HR", 75, 375),
        line("Detention - TGHU 882051 (3.0 hrs)", "DETENTION", 3, "HR", 75, 225),
      ],
    }));
    expect(r.po.short_pay_amount).toBe(300);
    expect(r.decision.decision).toBe("APPROVE_SHORT_PAY");
    expect(r.decision.approved_amount).toBe(4200);
  });

  const inv04 = invoice({
    vendor: "Harborview Terminal Operators", address: "Pier J, 1001 Harbor Plaza, Long Beach CA 90802", phone: "(562) 555-0167", last4: "8820",
    number: "HTO-2026-1187", date: "2026-12-11", po: "4500018270", total: 28640,
    lines: [
      line("Terminal handling charge (THC)", "TERMINAL", 40, "CNTR", 385, 15400), line("Demurrage", "DEMURRAGE", 52, "CNTR-DAY", 165, 8580),
      line("Chassis usage", "CHASSIS", 66, "DAY", 45, 2970), line("Security / ISPS fee", "SECURITY", 40, "CNTR", 42.25, 1690),
    ],
  });

  it("04 perfect match over $10,000 still goes to the Controller", () => {
    const r = run(inv04);
    expect(r.po.status).toBe("passed");
    expect(r.decision.decision).toBe("ROUTE_CONTROLLER");
    expect(r.decision.assigned_queue).toBe("Controller");
  });

  it("04 auto-approves when the high-value threshold is raised to $30,000", () => {
    const r = run(inv04, { settings: { ...DEFAULT_SETTINGS, high_value_threshold: 30000 } });
    expect(r.decision.decision).toBe("AUTO_APPROVE");
  });

  it("05 reformatted number RC248790 is a duplicate of paid RC-24-8790", () => {
    expect(normalizeInvoiceNumber("RC248790")).toBe(normalizeInvoiceNumber("rc-24-8790"));
    const r = run(invoice({
      vendor: "Ridgeline Carriers LLC", address: "4820 Industrial Blvd, Dallas TX 75207", phone: "(214) 555-0182", last4: "5512",
      number: "RC248790", date: "2026-11-14", po: "4500017955", total: 4105,
      lines: [line("FTL Dry Van Linehaul - Dallas TX to Little Rock AR", "LINEHAUL", 1, "LOAD", 3690, 3690), line("Fuel Surcharge (DOE wk 45: 11.25%)", "FUEL_SURCHARGE", 1, "LOAD", 415, 415)],
      anomalies: [{ type: "REISSUE_OR_SECOND_NOTICE", description: "SECOND NOTICE - PAST DUE", severity: "high" }],
    }));
    expect(r.duplicate.details.matches[0]?.paid_date).toBe("2026-12-12");
    expect(r.decision.decision).toBe("HOLD_DUPLICATE");
    expect(r.decision.approved_amount).toBe(0);
    // The closed PO is a warning, not a failure, and backs up the duplicate finding.
    expect(r.po.status).toBe("warning");
    expect(r.po.summary).toContain("PO already fully invoiced");
    expect(r.duplicate.details.supporting_evidence?.[0]).toContain("4500017955");
  });

  it("a fully invoiced PO with no earlier invoice still goes to a person", () => {
    const r = run(invoice({
      vendor: "Ridgeline Carriers LLC", address: "4820 Industrial Blvd, Dallas TX 75207", phone: "(214) 555-0182", last4: "5512",
      number: "RC-24-9001", date: "2026-12-18", po: "4500017955", total: 900,
      lines: [line("Extra stop", "LINEHAUL", 1, "LOAD", 900, 900)],
    }));
    expect(r.po.status).toBe("warning");
    expect(r.decision.decision).not.toBe("AUTO_APPROVE");
    expect(r.decision.assigned_queue).toBe("AP Clerk");
  });

  it("06 three itemised parts lines are bundled against the single PO parts line", () => {
    const ex = invoice({
      vendor: "Apex Fleet Maintenance Inc.", address: "Columbus OH", phone: "(614) 555-0119", last4: "3306",
      number: "10519", date: "2026-12-12", po: "4500018252", total: 2142.1,
      lines: [
        { ...line("Brake chambers (2), slack adjusters (2)", "PARTS", 1, "EA", 612.4, 612.4), unit_price: null },
        { ...line("Brake shoes & drums - drive axles", "PARTS", 1, "EA", 547.2, 547.2), unit_price: null },
        { ...line("Air lines, fittings, misc parts", "PARTS", 1, "EA", 125, 125), qty: null, unit_price: null },
        line("Labor - brake system service", "LABOR", 6.5, "HR", 125, 812.5),
        line("Shop supplies", "SUPPLIES", 1, "EA", 45, 45),
      ],
    });
    const r = run(ex);
    expect(r.po.status).toBe("passed");
    expect(r.po.details.rows).toHaveLength(3);
    expect(r.po.details.rows[0]?.bundled).toHaveLength(3);
    expect(r.po.details.rows[0]?.invoice_amount).toBe(1284.6);
    expect(r.po.details.rows[0]?.variance).toBe(0);
    expect(r.po.details.rows[0]?.note).toContain("3 invoice lines bundled → PO line 1");
  });

  it("bundled lines that add up to more than the PO line still fail", () => {
    const r = run(invoice({
      vendor: "Apex Fleet Maintenance Inc.", address: "Columbus OH", phone: "(614) 555-0119", last4: "3306",
      number: "10520", date: "2026-12-12", po: "4500018252", total: 2257.5,
      lines: [
        { ...line("Brake chambers", "PARTS", 1, "EA", 700, 700), unit_price: null },
        { ...line("Brake shoes", "PARTS", 1, "EA", 700, 700), unit_price: null },
        line("Labor - brake system service", "LABOR", 6.5, "HR", 125, 812.5),
        line("Shop supplies", "SUPPLIES", 1, "EA", 45, 45),
      ],
    }));
    expect(r.po.flags.map((f) => f.code)).toContain("PRICE_VARIANCE");
  });

  it("06 handwritten total change goes to a document specialist", () => {
    const ex = invoice({
      vendor: "Apex Fleet Maintenance Inc.", address: "Columbus OH", phone: "(614) 555-0119", last4: "3306",
      number: "10519", date: "2026-12-12", po: "none", total: 2248.08,
      lines: [line("Brake system service", "PARTS", 1, "JOB", 1284.6, 1284.6)],
      anomalies: [{ type: "HANDWRITTEN_ALTERATION", description: "Total changed by hand from 2,248.08 to 2,348.08", severity: "high" }],
    });
    expect(run(ex).decision.decision).toBe("ROUTE_SPECIALIST");
    expect(run(ex).decision.assigned_queue).toBe("Doc Specialist");
  });

  it("07 bank change resolves to the El Paso branch and holds for callback on the number on file", () => {
    const r = run(invoice({
      vendor: "Crossborder Customs Brokerage Inc. - El Paso", address: "1250 Gateway Blvd W, El Paso TX 79936", phone: "(915) 555-0158", last4: "9930",
      number: "CCB-EP-30912", date: "2026-12-13", po: "4500018281", total: 4907.4,
      lines: [
        line("Customs entry filing", "BROKERAGE", 1, "EA", 175, 175), line("ISF filing", "BROKERAGE", 1, "EA", 35, 35),
        line("Single transaction bond", "BOND", 1, "EA", 85, 85), line("Duties & taxes advanced on your behalf", "DISBURSEMENT", 1, "EA", 4612.4, 4612.4),
      ],
      anomalies: [{ type: "BANK_CHANGE_NOTICE", description: "Our banking details have changed effective immediately.", severity: "high" }],
    }));
    expect(r.vendor.vendor?.vendor_id).toBe("V-10064");
    expect(r.po.status).toBe("passed");
    expect(r.decision.decision).toBe("HOLD_VENDOR_VERIFICATION");
    expect(r.decision.next_action).toContain("(915) 555-0158");
  });
});

describe("decision card wording", () => {
  it("names the amount by what is happening to it", () => {
    expect(paymentStatus("HOLD_DUPLICATE", 0, 4105)).toMatchObject({ label: "Payment on hold", amount: "$4,105.00" });
    expect(paymentStatus("ROUTE_CONTROLLER", 0, 28640)).toMatchObject({ label: "Awaiting approval", amount: "$28,640.00" });
    expect(paymentStatus("APPROVE_SHORT_PAY", 4200, 4500)).toEqual({ label: "Approved to pay", amount: "$4,200.00", sub: "of $4,500.00 invoiced" });
    expect(paymentStatus("AUTO_APPROVE", 4312, 4312)).toEqual({ label: "Approved to pay", amount: "$4,312.00", sub: null });
  });
});

describe("reviewer actions", () => {
  const controller = { decision: "ROUTE_CONTROLLER", invoice_total: 28640, approved_amount: 0 };
  const shortPay = { decision: "APPROVE_SHORT_PAY", invoice_total: 4500, approved_amount: 4200 };
  const held = { decision: "HOLD_DUPLICATE", invoice_total: 4105, approved_amount: 0 };

  it("approve releases the full total on a routed invoice and the recommended amount on a short-pay", () => {
    expect(reviewOutcome(controller, { action: "approve" })).toEqual({ ok: true, approved_amount: 28640 });
    expect(reviewOutcome(shortPay, { action: "approve" })).toEqual({ ok: true, approved_amount: 4200 });
  });

  it("override needs a note", () => {
    expect(reviewOutcome(held, { action: "override", note: "  " }).ok).toBe(false);
    expect(reviewOutcome(held, { action: "override", note: "Vendor confirmed separate load" })).toEqual({ ok: true, approved_amount: 4105 });
  });

  it("a held payment cannot be released with a plain approve", () => {
    expect(availableReviewActions(held)).not.toContain("approve");
    expect(reviewOutcome(held, { action: "approve" }).ok).toBe(false);
  });

  it("an adjusted amount must be above zero and no more than the invoice total", () => {
    expect(reviewOutcome(shortPay, { action: "approve_adjusted", amount: 4350 })).toEqual({ ok: true, approved_amount: 4350 });
    expect(reviewOutcome(shortPay, { action: "approve_adjusted", amount: 0 }).ok).toBe(false);
    expect(reviewOutcome(shortPay, { action: "approve_adjusted", amount: 4500.5 }).ok).toBe(false);
    expect(reviewOutcome(shortPay, { action: "approve_adjusted" }).ok).toBe(false);
  });

  it("reject pays nothing", () => {
    expect(reviewOutcome(controller, { action: "reject" })).toEqual({ ok: true, approved_amount: 0 });
  });
});
