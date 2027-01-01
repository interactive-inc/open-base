import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const key = crypto.randomUUID()
const request = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Office cleaning for April",
  payee: { name: "Example Supplier", counterparty: { id: crypto.randomUUID(), revision: 1 } },
  currency: "JPY",
  amount_minor: 110000,
  issued_on: "2027-04-30",
  due_on: "2027-05-31",
  method: "bank_transfer",
  bank_account: { id: crypto.randomUUID(), revision: 2 },
  purchase_ids: [crypto.randomUUID()],
  evidence: [
    {
      attachment_id: crypto.randomUUID(),
      sha256: "a".repeat(64),
      file_name: "invoice.pdf",
      content_type: "application/pdf",
      byte_size: 1000,
      form: "electronic",
      received_on: "2027-05-01",
    },
  ],
  note: null,
  status: "draft",
  application_number: null,
  reason: "Invoice received",
}

export const paymentRequestCases: ToolCase[] = [
  {
    tool: "list_payment_requests",
    args: {
      counterparty_id: request.payee.counterparty.id,
      purchase_id: request.purchase_ids[0],
      status: "approved",
      reconcile: "purchases",
      due_from: "2027-05-01",
      due_by: "2027-05-31",
      max_minor: 200000,
    },
    method: "GET",
    path: "/accounting/payment-requests",
    query: {
      counterparty_id: request.payee.counterparty.id,
      purchase_id: request.purchase_ids[0],
      status: "approved",
      reconcile: "purchases",
      due_from: "2027-05-01",
      due_by: "2027-05-31",
      max_minor: "200000",
    },
  },
  {
    tool: "save_payment_request",
    args: { idempotency_key: key, record: request },
    method: "POST",
    path: "/accounting/payment-requests",
    body: request,
    headers: { "idempotency-key": key },
  },
]
