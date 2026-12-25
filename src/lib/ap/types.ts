import type { ANOMALY_TYPES, CHARGE_TYPES } from "./extraction-schema";

export type ChargeType = (typeof CHARGE_TYPES)[number];
export type AnomalyType = (typeof ANOMALY_TYPES)[number];

export interface ExtractedLine {
  description: string;
  qty: number | null;
  uom: string | null;
  unit_price: number | null;
  amount: number | null;
  charge_type: ChargeType;
  confidence: number;
}

export interface ExtractedAnomaly {
  type: AnomalyType;
  description: string;
  severity: "low" | "medium" | "high";
}

export interface Extraction {
  document_quality: { is_scanned: boolean; issues: string[] };
  vendor: {
    name: string | null;
    address: string | null;
    phone: string | null;
    tax_id: string | null;
    remit_to_bank_name: string | null;
    remit_to_account_last4: string | null;
  };
  invoice_number: string | null;
  invoice_date: string | null;
  po_number: string | null;
  currency: string | null;
  payment_terms: string | null;
  line_items: ExtractedLine[];
  subtotal: number | null;
  tax: number | null;
  total: number | null;
  anomalies: ExtractedAnomaly[];
  field_confidence: {
    vendor: number;
    invoice_number: number;
    invoice_date: number;
    po_number: number;
    total: number;
    line_items: number;
  };
  source_snippets: {
    invoice_number: string | null;
    po_number: string | null;
    total: string | null;
  };
}

export interface Vendor {
  vendor_id: string;
  vendor_name: string;
  aliases: string | null;
  branch: string | null;
  category: string | null;
  status: string | null;
  remit_to_bank: string | null;
  payment_terms: string | null;
  tax_id: string | null;
  phone_on_file: string | null;
}

export interface PoHeader {
  po_number: string;
  vendor_id: string | null;
  po_date: string | null;
  description: string | null;
  po_total: number | null;
  invoiced_to_date: number | null;
  remaining_balance: number | null;
  status: string | null;
  requester: string | null;
  currency: string | null;
}

export interface PoLine {
  po_number: string | null;
  line_no: number | null;
  description: string | null;
  charge_type: string | null;
  qty: number | null;
  uom: string | null;
  unit_price: number | null;
  line_amount: number | null;
}

export interface ContractRate {
  vendor_id: string | null;
  charge_type: string | null;
  rate: string | null;
  uom: string | null;
  free_time: string | null;
  rule: string | null;
}

/** A previously seen invoice: from the payment history or from an earlier run in this app. */
export interface PriorInvoice {
  source: "history" | "run";
  vendor_id: string | null;
  invoice_number: string | null;
  invoice_date: string | null;
  invoice_total: number | null;
  status: string | null;
  paid_date: string | null;
}

export interface Settings {
  high_value_threshold: number;
  price_tolerance_pct: number;
  price_tolerance_abs: number;
  fuel_tolerance_pct: number;
  min_confidence: number;
}

export const DEFAULT_SETTINGS: Settings = {
  high_value_threshold: 10000,
  price_tolerance_pct: 2,
  price_tolerance_abs: 50,
  fuel_tolerance_pct: 5,
  min_confidence: 0.9,
};

export type StageStatus = "pending" | "running" | "passed" | "warning" | "failed";
export type ResultStatus = "passed" | "warning" | "failed";

export type FlagCode =
  | "DUPLICATE"
  | "BANK_MISMATCH"
  | "BANK_CHANGE_NOTICE"
  | "VENDOR_INACTIVE"
  | "VENDOR_NOT_FOUND"
  | "LOW_CONFIDENCE"
  | "HANDWRITTEN_ALTERATION"
  | "TOTALS_MISMATCH"
  | "HIGH_SEVERITY_ANOMALY"
  | "MISSING_FIELD"
  | "PO_NOT_FOUND"
  | "PO_VENDOR_MISMATCH"
  | "PO_CLOSED"
  | "PRICE_VARIANCE"
  | "NOT_ON_PO"
  | "OVER_PO_BALANCE"
  | "HIGH_VALUE"
  | "SHORT_PAY";

export interface Flag {
  code: FlagCode;
  message: string;
}

export interface VendorCandidate {
  vendor_id: string;
  vendor_name: string;
  branch: string | null;
  status: string | null;
  matched_on: string[];
  chosen: boolean;
  note: string;
}

export interface VendorResult {
  status: ResultStatus;
  summary: string;
  flags: Flag[];
  vendor: Vendor | null;
  details: {
    extracted_name: string | null;
    candidates: VendorCandidate[];
    why: string;
    bank: {
      invoice_last4: string | null;
      master_last4: string | null;
      master_bank: string | null;
      result: "match" | "mismatch" | "not_checked";
    };
  };
}

export interface PoMatchRow {
  invoice_description: string;
  invoice_amount: number | null;
  po_description: string | null;
  po_amount: number | null;
  variance: number | null;
  rule: string;
  result: "pass" | "warn" | "fail" | "info";
  note: string;
  allowed_amount: number | null;
  /** Set when several invoice lines were added up against one PO line. */
  bundled?: { description: string; amount: number | null }[];
}

export interface PoResult {
  status: ResultStatus;
  summary: string;
  flags: Flag[];
  short_pay_amount: number;
  details: {
    po: PoHeader | null;
    rows: PoMatchRow[];
    balance: {
      base_billed: number;
      remaining_balance: number | null;
      result: "pass" | "fail" | "not_checked";
      note: string;
    };
    short_pay_amount: number;
    /** The PO is closed or has nothing left to bill. */
    fully_invoiced?: boolean;
  };
}

export interface DuplicateMatch {
  source: "history" | "run";
  vendor_id: string | null;
  invoice_number: string | null;
  invoice_date: string | null;
  invoice_total: number | null;
  status: string | null;
  paid_date: string | null;
  reason: string;
}

export interface DuplicateResult {
  status: ResultStatus;
  summary: string;
  flags: Flag[];
  details: {
    normalized_number: string | null;
    vendor_scope: string[];
    checked_history: number;
    checked_runs: number;
    matches: DuplicateMatch[];
    same_number_other_vendor: DuplicateMatch[];
    supporting_evidence?: string[];
  };
}

export interface ControlCheck {
  name: string;
  explain: string;
  result: "pass" | "fail";
  detail: string;
}

export interface ControlsResult {
  status: ResultStatus;
  summary: string;
  flags: Flag[];
  details: { controls: ControlCheck[] };
}

export type DecisionCode =
  | "HOLD_DUPLICATE"
  | "HOLD_VENDOR_VERIFICATION"
  | "ROUTE_SPECIALIST"
  | "ROUTE_CONTROLLER"
  | "APPROVE_SHORT_PAY"
  | "AUTO_APPROVE";

export type Queue = "None" | "AP Clerk" | "Doc Specialist" | "Controller" | "Vendor Management";

export interface Decision {
  decision: DecisionCode;
  decision_label: string;
  assigned_queue: Queue;
  approved_amount: number;
  invoice_total: number | null;
  next_action: string;
  flags: Flag[];
  /** The rule that won, in plain words. */
  rule: string;
}

export const STAGES = [
  { no: 1, name: "Intake" },
  { no: 2, name: "Document triage" },
  { no: 3, name: "Extraction" },
  { no: 4, name: "Vendor resolution" },
  { no: 5, name: "PO match" },
  { no: 6, name: "Duplicate check" },
  { no: 7, name: "Controls & risk" },
  { no: 8, name: "Decision" },
] as const;

export type ReviewAction = "approve" | "approve_adjusted" | "reject" | "override";
