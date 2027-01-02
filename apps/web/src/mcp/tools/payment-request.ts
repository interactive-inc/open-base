import { paymentRequestInputSchema } from "@/api/http/accounting/payment-request-input"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { apiRequest } from "@/mcp/lib/api-request"

const root = "/accounting/payment-requests"

/** 支払依頼。届いた請求書を払ってよいかの承認を取り、その結果を記録する。送金はしない。 */
export function registerPaymentRequestTools(server: McpServer) {
  server.tool(
    "list_payment_requests",
    "List requests to pay an invoice that arrived: payee, amount_minor including tax in the smallest unit of the currency, issued_on (the date on the invoice), due_on, method, bank_account, purchase_ids, evidence and status (draft, approved, voided or discarded). Filter by counterparty_id, purchase_id, status, the due date range matching the first installment by default or any installment with due_scope set to any (sorted by due date), the invoice date range from and to, or the amount range; search matches a part of the name or the payee name. Without payment_request:read you see only your own requests. A draft with evidence carries approval_payload, the body to submit for approval, and an approved request carries the one to submit for voiding. That body holds the bank account number, so it is null for requests that name a bank account unless you can read bank accounts. With purchase:read, check schedule_review on current drafts for linked purchases, deadlines and cumulative shortfall_minor before approval. With bank account access, stop for bank_account_review=review and verify changes through a previously known channel. Set reconcile to purchases with purchase:read and history off to compare approved requests with the linked purchase payments, outstanding amounts and cumulative shortfall at each due date. Review mismatches and check the journal for requests without purchases. It keeps the bank account revision that was approved, so before paying check in list_counterparty_bank_accounts that this is still the latest revision and active; if it is not, void the request and make a new one. get_record_attachment_url gives the URL that saves an invoice file. Reads record the IDs and revisions in the audit, never amounts, names or search words.",
    {
      id: z.uuid().lowercase().optional(),
      counterparty_id: z.uuid().lowercase().optional(),
      purchase_id: z.uuid().lowercase().optional(),
      status: z.enum(["draft", "approved", "voided", "discarded"]).optional(),
      due_scope: z.literal("any").optional(),
      reconcile: z.literal("purchases").optional(),
      due_from: z.iso.date().optional(),
      due_by: z.iso.date().optional(),
      from: z.iso.date().optional(),
      to: z.iso.date().optional(),
      min_minor: z.number().int().min(0).optional(),
      max_minor: z.number().int().min(0).optional(),
      search: z.string().trim().min(1).max(200).optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(root, { query })),
  )
  server.tool(
    "save_payment_request",
    "Draft, correct, discard, or record the approval or voiding of a request to pay an invoice only with explicit user intent. For a split payment, include all installments in one request with increasing due_on dates and positive amount_minor adding to the request amount. Set due_on on the request to the first date. Expected revision 0 with status draft makes a request. payee.name alone is enough; to name a bank account or purchases, point payee.counterparty at the counterparty and copy its revision and name from a fresh read. bank_account needs method bank_transfer and the latest revision of an active account of that counterparty. Never write an account number in name, note or reason, because people who cannot read bank accounts read those fields. A purchase must be ordered, not cancelled, not yet paid, and belong to the same counterparty; two open requests cannot name the same purchase. Attach the invoice you uploaded as an unused attachment with its hash; later versions keep every earlier file and append new ones. Before drafting, search for another request for the same invoice, because one without purchases is not refused as a duplicate. Then submit the approval_payload from list_payment_requests as the person who made the request; someone else must approve it. Record the result with status approved, the application_number and otherwise unchanged fields. After approval nothing changes: to correct it, void it with an approval of its own, submitted by the person who records the voiding, and make a new request. Discard a draft that is not needed. Only the requester corrects a draft. This never sends money. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: paymentRequestInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(root, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
}
