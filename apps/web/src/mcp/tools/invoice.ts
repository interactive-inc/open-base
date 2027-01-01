import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { jsonResult } from "@/mcp/lib/json-result"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { apiRequest } from "@/mcp/lib/api-request"
import { invoiceInputSchema } from "@/api/http/accounting/invoice-input"
import { invoicePaymentInputSchema } from "@/api/http/accounting/invoice-payment-input"

const catalogQuery = {
  id: z.uuid().lowercase().optional(),
  search: z.string().trim().min(1).max(200).optional(),
  history: z.boolean().optional(),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}

/** 請求書、返還の請求書、入金と消し込み、売掛金。交付と取消は承認を受けてから確定し、このツールは承認しない。 */
export function registerInvoiceTools(server: McpServer) {
  server.tool(
    "invoice_records",
    "Search invoices and return (credit) invoices by issue date range, counterparty ID, status, kind or the exact number your company gave them, or by note, line description and original invoice ID. Drafts include the approval_payload to submit for issuing, issued invoices the payload to submit for voiding, and issue.number, the sequence number assigned when they were issued. For net tax totals by rate use tax_groups=1 with from and to, optionally counterparty_id and recorded_through, without list filters. Uses issue dates, subtracts returns and excludes voided invoices.",
    {
      ...catalogQuery,
      tax_groups: z.literal("1").optional(),
      recorded_through: z.iso.datetime({ precision: 3 }).optional(),
      from: z.iso.date().optional(),
      to: z.iso.date().optional(),
      counterparty_id: z.uuid().lowercase().optional(),
      status: z.enum(["draft", "issued", "voided", "discarded"]).optional(),
      kind: z.enum(["invoice", "return"]).optional(),
      number: z.string().trim().min(1).max(200).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/accounting/invoices", { query })),
  )
  server.tool(
    "invoice_approval_lines",
    "Read only the lines for an exact invoice issue or void application you can decide or have decided. Use invoice_record_id and invoice_record_revision from its payload. The read is audited.",
    {
      invoice_record_id: z.uuid().lowercase(),
      invoice_record_revision: z.number().int().positive().max(2147483647),
      application_number: z.number().int().positive().max(2147483647),
    },
    toolAnnotations.readOnly,
    async ({ invoice_record_id, invoice_record_revision, application_number }) =>
      jsonResult(
        await apiRequest(
          `/accounting/invoices/${invoice_record_id}/revisions/${invoice_record_revision}/approval-lines`,
          {
            query: { application_number },
          },
        ),
      ),
  )
  server.tool(
    "invoice_save",
    "On issue only, optionally set change.copy to the SHA-256 hex digest and byte_size of the issued file. Retain the actual file outside the ledger. Draft, revise, issue, void or discard an invoice or a return invoice only with explicit user intent. Amounts are integer yen; each line has a tax category and the transaction date that picks its rate, and tax is rounded once per rate per invoice by the consumption tax rules. A company marked exempt with no registration history issues ordinary invoices with a null registration number and qualified=false in the approval terms. Lines from an order copy its agreed lines. To split one line, set order_start to the first unit number (1-based); the discount is the difference of cumulative discounts rounded down at the end and before the start. Issued ranges cannot overlap; lines from a contract name its revision and billing period. Contract prices must be in yen. Check unit prices, recurring limits across invoices per cycle starting on the contract start date and the cumulative fixed limit using a consistent price basis. number is the number your company gives the invoice; leave it out if there is none. No two invoices share one, a revised draft may add it, and it never changes once set. Optionally name the contact channel to send it to by ID and current revision; it must belong to the counterparty's organization (or one of its departments) or person, be active and valid on the issue date (needs the contact feature and contact:read), and it is fixed once issued, while the recipient name stays the counterparty name snapshot. A billing_plan (id, revision, line) links one installment to a draft with billing:read. Keep it unchanged for issue and void, which update the installment atomically with billing:write. Issue or void only with the application number another person approved; this tool cannot approve. Fix an issued invoice by voiding it and issuing a corrected one that names it as original, or issue a return invoice against it for returns and discounts. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: invoiceInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/accounting/invoices", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "invoice_payment_records",
    "Search recorded payments by received date range, counterparty ID, an invoice they are applied to, or the transfer reference, with allocated and unapplied amounts.",
    {
      ...catalogQuery,
      from: z.iso.date().optional(),
      to: z.iso.date().optional(),
      counterparty_id: z.uuid().lowercase().optional(),
      invoice_id: z.uuid().lowercase().optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/accounting/invoices/payments", { query })),
  )
  server.tool(
    "invoice_payment_approval_payload",
    "Prepare the exact application payload for a new payment revision without saving or submitting it. When payment approval is configured, submit this payload for another person to approve, then save the same record with approval.type approved and the application_number.",
    { record: invoicePaymentInputSchema },
    toolAnnotations.readOnly,
    async ({ record }) =>
      jsonResult(
        await apiRequest("/accounting/invoices/payments", {
          method: "POST",
          json: { preview: record },
        }),
      ),
  )
  server.tool(
    "invoice_payment_save",
    "Record a received payment, reapply it, or void a wrong record only with explicit user intent. Apply it to one or more issued invoices of the same counterparty, never more than each invoice's outstanding amount; a partial payment leaves the rest outstanding and an overpayment stays unapplied. Record a completed refund by appending one active refund to refunds using change.type refunded, up to the unapplied balance. To void a refund, mark that item voided and use refund_voided with its refund_id. Keep allocations unchanged for both. If approval is configured, prepare with invoice_payment_approval_payload first. This records money received or refunded and never sends or collects money. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: invoicePaymentInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/accounting/invoices/payments", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "invoice_receivables",
    "List accounts receivable: issued invoices that are not voided with an outstanding amount after return invoices and applied payments, ordered by due date. Set as_of to include invoices, returns and payments dated through that day, using current corrections. Optionally set recorded_through to a UTC timestamp with milliseconds to use only revisions known then. Set overdue_on to list only invoices due before that date that still have an amount outstanding.",
    {
      counterparty_id: z.uuid().lowercase().optional(),
      overdue_on: z.iso.date().optional(),
      as_of: z.iso.date().optional(),
      recorded_through: z.iso.datetime({ precision: 3 }).optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/accounting/invoices/receivables", { query })),
  )
}
