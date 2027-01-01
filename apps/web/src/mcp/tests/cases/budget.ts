import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const id = crypto.randomUUID()
const budget = {
  id,
  expected_revision: 1,
  title: "Fiscal 2027 budget",
  fiscal_year: { starts_month: "2027-04", ends_month: "2028-03" },
  scope: { kind: "company" },
  lines: [{ account_id: crypto.randomUUID(), month: "2027-04", amount_yen: 300000 }],
  change: { type: "confirmed", application_number: 9 },
  reason: "Approved",
}
const key = crypto.randomUUID()

export const budgetCases: ToolCase[] = [
  {
    tool: "list_budgets",
    args: { month: "2027-05", status: "draft" },
    method: "GET",
    path: "/accounting/budgets",
    query: { month: "2027-05", status: "draft" },
  },
  {
    tool: "save_budget",
    args: { idempotency_key: key, record: budget },
    method: "POST",
    path: "/accounting/budgets",
    body: budget,
    headers: { "idempotency-key": key },
  },
  {
    tool: "get_budget_variance",
    args: { budget_id: id, revision: 2, compare_revision: 3, descendants_on: "2027-07-01" },
    method: "GET",
    path: `/accounting/budgets/${id}/variance`,
    query: { revision: "2", compare_revision: "3", descendants_on: "2027-07-01" },
  },
  {
    tool: "delete_budget",
    args: { id, expected_revision: 2 },
    method: "DELETE",
    path: `/accounting/budgets/${id}`,
    query: { expected_revision: "2" },
  },
]
