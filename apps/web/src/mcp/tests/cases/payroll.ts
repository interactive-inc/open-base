import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const key = crypto.randomUUID()
const result = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  employee_id: crypto.randomUUID(),
  kind: "bonus",
  period: { starts_on: "2027-04-01", ends_on: "2027-09-30" },
  paid_on: "2027-12-10",
  source: { name: "Example Payroll", reference: "2027-12-1" },
  attendance: null,
  earnings: [{ name: "Bonus", amount_yen: 300000 }],
  deductions: [{ name: "Income tax", amount_yen: 30000 }],
  employer_costs: [],
  gross_yen: 300000,
  deductions_yen: 30000,
  net_yen: 270000,
  status: "recorded",
  reason: "Paid in December",
}
const query = {
  employee_id: result.employee_id,
  paid_from: "2027-12-01",
  paid_to: "2027-12-31",
  status: "recorded",
}
const range = { from: "2027-12", to: "2027-12" }

export const payrollCases: ToolCase[] = [
  {
    tool: "list_payroll_results",
    args: query,
    method: "GET",
    path: "/accounting/payroll/results",
    query,
  },
  {
    tool: "get_payroll_totals",
    args: range,
    method: "GET",
    path: "/accounting/payroll/results/totals",
    query: range,
  },
  {
    tool: "save_payroll_result",
    args: { idempotency_key: key, record: result },
    method: "POST",
    path: "/accounting/payroll/results",
    body: result,
    headers: { "idempotency-key": key },
  },
]
