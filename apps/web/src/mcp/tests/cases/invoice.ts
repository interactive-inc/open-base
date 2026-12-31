import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const invoice = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  kind: "invoice",
  number: "INV-001",
  billing_plan: { id: crypto.randomUUID(), revision: 1, line: 1 },
  original: null,
  basis: null,
  counterparty: { id: crypto.randomUUID(), revision: 1, name: "Example Customer" },
  contact: { id: crypto.randomUUID(), revision: 1 },
  issued_on: "2027-04-30",
  due_on: "2027-05-31",
  price_basis: "exclusive",
  lines: [
    {
      description: "Consulting",
      quantity: 1,
      unit_minor: 10000,
      discount_minor: 0,
      amount_minor: 10000,
      tax: {
        category: "standard",
        taxed_on: "2027-04-30",
        date_basis: "service_completion",
        transitional: null,
      },
      order_line: null,
    },
  ],
  note: null,
  status: "draft",
  change: { type: "drafted" },
  reason: "Bill April",
}
const payment = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  counterparty: invoice.counterparty,
  received_on: "2027-05-20",
  amount_minor: 11000,
  method: "bank_transfer",
  reference: null,
  allocations: [{ invoice_id: invoice.id, amount_minor: 11000 }],
  status: "active",
  change: { type: "recorded" },
  reason: "Received",
}
const keys = [crypto.randomUUID(), crypto.randomUUID()] as const

export const invoiceCases: ToolCase[] = [
  {
    tool: "invoice_records",
    args: { from: "2027-04-01", status: "issued", kind: "invoice", number: invoice.number },
    method: "GET",
    path: "/accounting/invoices",
    query: { from: "2027-04-01", status: "issued", kind: "invoice", number: invoice.number },
  },
  {
    tool: "invoice_approval_lines",
    args: { invoice_record_id: invoice.id, invoice_record_revision: 2, application_number: 9 },
    method: "GET",
    path: `/accounting/invoices/${invoice.id}/revisions/2/approval-lines`,
    query: { application_number: "9" },
  },
  {
    tool: "invoice_save",
    args: { idempotency_key: keys[0], record: invoice },
    method: "POST",
    path: "/accounting/invoices",
    body: invoice,
    headers: { "idempotency-key": keys[0] },
  },
  {
    tool: "invoice_payment_records",
    args: { invoice_id: invoice.id },
    method: "GET",
    path: "/accounting/invoices/payments",
    query: { invoice_id: invoice.id },
  },
  {
    tool: "invoice_payment_save",
    args: { idempotency_key: keys[1], record: payment },
    method: "POST",
    path: "/accounting/invoices/payments",
    body: payment,
    headers: { "idempotency-key": keys[1] },
  },
  {
    tool: "invoice_receivables",
    args: { overdue_on: "2027-06-01", limit: 20 },
    method: "GET",
    path: "/accounting/invoices/receivables",
    query: { overdue_on: "2027-06-01", limit: "20" },
  },
]
