// The extraction contract the AI reader must fill in. The AI only reads; it never decides.

export const CHARGE_TYPES = [
  "LINEHAUL",
  "FUEL_SURCHARGE",
  "DETENTION",
  "DEMURRAGE",
  "TERMINAL",
  "CHASSIS",
  "SECURITY",
  "STORAGE",
  "HANDLING",
  "PARTS",
  "LABOR",
  "SUPPLIES",
  "BROKERAGE",
  "BOND",
  "DISBURSEMENT",
  "FUEL",
  "TAX",
  "OTHER",
] as const;

export const ANOMALY_TYPES = [
  "STAMP_OVER_CONTENT",
  "HANDWRITTEN_ALTERATION",
  "STRIKETHROUGH",
  "SIGNATURE_OVER_CONTENT",
  "BANK_CHANGE_NOTICE",
  "REISSUE_OR_SECOND_NOTICE",
  "MISSING_FIELD",
  "TOTALS_DONT_RECONCILE",
  "OTHER",
] as const;

export const EXTRACTION_MODEL = "google/gemini-3.8-flash" as const;
export const REASONING_MODEL = "openai/gpt-6-astra" as const;

const nullableString = { type: ["string", "null"] };
const nullableNumber = { type: ["number", "null"] };
const confidence = { type: "number", minimum: 0, maximum: 1 };

export const EXTRACTION_TOOL_NAME = "record_invoice";

export const EXTRACTION_PARAMETERS = {
  type: "object",
  properties: {
    document_quality: {
      type: "object",
      properties: {
        is_scanned: { type: "boolean" },
        issues: { type: "array", items: { type: "string" } },
      },
      required: ["is_scanned", "issues"],
    },
    vendor: {
      type: "object",
      properties: {
        name: nullableString,
        address: nullableString,
        phone: nullableString,
        tax_id: nullableString,
        remit_to_bank_name: nullableString,
        remit_to_account_last4: nullableString,
      },
      required: [
        "name",
        "address",
        "phone",
        "tax_id",
        "remit_to_bank_name",
        "remit_to_account_last4",
      ],
    },
    invoice_number: nullableString,
    invoice_date: {
      type: ["string", "null"],
      description: "Invoice date as YYYY-MM-DD",
    },
    po_number: nullableString,
    currency: nullableString,
    payment_terms: nullableString,
    line_items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          description: { type: "string" },
          qty: nullableNumber,
          uom: nullableString,
          unit_price: nullableNumber,
          amount: nullableNumber,
          charge_type: { type: "string", enum: CHARGE_TYPES },
          confidence,
        },
        required: [
          "description",
          "qty",
          "uom",
          "unit_price",
          "amount",
          "charge_type",
          "confidence",
        ],
      },
    },
    subtotal: nullableNumber,
    tax: nullableNumber,
    total: nullableNumber,
    anomalies: {
      type: "array",
      items: {
        type: "object",
        properties: {
          type: { type: "string", enum: ANOMALY_TYPES },
          description: { type: "string" },
          severity: { type: "string", enum: ["low", "medium", "high"] },
        },
        required: ["type", "description", "severity"],
      },
    },
    field_confidence: {
      type: "object",
      properties: {
        vendor: confidence,
        invoice_number: confidence,
        invoice_date: confidence,
        po_number: confidence,
        total: confidence,
        line_items: confidence,
      },
      required: ["vendor", "invoice_number", "invoice_date", "po_number", "total", "line_items"],
    },
    source_snippets: {
      type: "object",
      properties: {
        invoice_number: nullableString,
        po_number: nullableString,
        total: nullableString,
      },
      required: ["invoice_number", "po_number", "total"],
    },
  },
  required: [
    "document_quality",
    "vendor",
    "invoice_number",
    "invoice_date",
    "po_number",
    "currency",
    "payment_terms",
    "line_items",
    "subtotal",
    "tax",
    "total",
    "anomalies",
    "field_confidence",
    "source_snippets",
  ],
} as const;

export const EXTRACTION_SYSTEM_PROMPT = `You are a meticulous accounts-payable document reader. Extract only what is printed or written. Never guess or fill in missing values — return null and add a MISSING_FIELD anomaly. If a value is altered by hand, report the printed value AND add a HANDWRITTEN_ALTERATION anomaly with both values. Lower confidence for any field that is obscured by stamps, signatures, blur or skew. Flag any text announcing changed bank or payment details. Flag 'second notice', 'reissued' or 'past due' markings.

Reading rules:
- The vendor is the company that issued the invoice (the letterhead), never the bill-to customer. vendor.address is the vendor's own address from the letterhead. vendor.remit_to_account_last4 is the last 4 digits of the remit-to bank account, digits only.
- List every charge row as its own line item, in the order printed. Do not list subtotal, total or summary rows as line items.
- charge_type: FUEL_SURCHARGE is a carrier's fuel surcharge on a load; FUEL is bulk fuel purchased. DISBURSEMENT is money the vendor paid on the customer's behalf and is passing through (for example duties and taxes advanced by a customs broker). TAX is only sales tax charged on this invoice itself.
- tax is the sales tax amount printed on the invoice (0 when it prints 0 or exempt, null when no tax line is printed).
- Dates are returned as YYYY-MM-DD. Amounts are plain numbers without currency symbols or thousands separators.
- Confidence reflects legibility only. Clean, clearly legible printed text deserves 0.97 or higher; lower it only when a value is genuinely obscured, altered, ambiguous or hard to read.
- Only report anomalies that are actually visible on the document. A clean invoice has an empty anomalies list. Use severity "high" for handwritten alterations of amounts, bank-change notices and second/past-due notices.
- source_snippets hold the exact characters you read for that field, as printed.`;
