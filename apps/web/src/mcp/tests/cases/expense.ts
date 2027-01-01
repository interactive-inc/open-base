import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const expense = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  spent_on: "2027-04-10",
  payee: { name: "Example Cafe", registration_number: null, counterparty: null },
  purpose: "Meeting with a customer",
  account_code: null,
  lines: [
    { category: "reduced_food", amount_minor: 1010, stated_tax_minor: 10, transitional: null },
  ],
  evidence: [
    {
      attachment_id: crypto.randomUUID(),
      sha256: "a".repeat(64),
      file_name: "receipt.jpg",
      content_type: "image/jpeg",
      byte_size: 1000,
      form: "scan",
      received_on: "2027-04-10",
    },
  ],
  corrects: null,
  note: null,
  status: "draft",
  change: { type: "drafted" },
  reason: "Claim",
}
const key = crypto.randomUUID()

export const expenseCases: ToolCase[] = [
  {
    tool: "list_expense_claims",
    args: { from: "2027-04-01", max_minor: 5000, status: "approved", scan_input_over: 7 },
    method: "GET",
    path: "/accounting/expenses",
    query: { from: "2027-04-01", max_minor: "5000", status: "approved", scan_input_over: "7" },
  },
  {
    tool: "save_expense_claim",
    args: { idempotency_key: key, record: expense },
    method: "POST",
    path: "/accounting/expenses",
    body: expense,
    headers: { "idempotency-key": key },
  },
]
