import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const key = crypto.randomUUID()
const root = "/accounting/cash"
const account = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Main account",
  kind: "ordinary",
  bank: { name: "Example Bank", branch_name: "Main" },
  number_last4: "1234",
  currency: "JPY",
  status: "active",
  reason: "Opened",
}
const balance = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  account_id: account.id,
  balance_on: "2027-12-31",
  amount_minor: 1000000,
  verification: { evidence: "website", checked_on: "2028-01-04" },
  status: "recorded",
  reason: "Year end",
}
const movement = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  account_id: account.id,
  moved_on: "2028-01-04",
  amount_minor: -5000,
  description: "Supplies",
  payment_request_id: crypto.randomUUID(),
  status: "recorded",
  reason: "Paid",
}
const query = {
  account_id: account.id,
  from: "2027-12-01",
  to: "2027-12-31",
  status: "recorded",
}
const range = { account_id: account.id, from: "2027-12-01", to: "2027-12-31" }
const forecast = { until: "2028-03-31", currency: "JPY" }

const save = (tool: string, path: string, record: object): ToolCase => ({
  tool,
  args: { idempotency_key: key, record },
  method: "POST",
  path: `${root}/${path}`,
  body: record,
  headers: { "idempotency-key": key },
})

const read = (tool: string, path: string, args: Record<string, string>): ToolCase => ({
  tool,
  args,
  method: "GET",
  path: `${root}/${path}`,
  query: args,
})

export const cashCases: ToolCase[] = [
  read("list_cash_accounts", "accounts", { status: "active" }),
  read("list_cash_balances", "balances", query),
  read("list_cash_movements", "movements", query),
  read("get_cash_reconciliation", "reconciliations", range),
  read("get_cash_forecast", "forecast", forecast),
  save("save_cash_account", "accounts", account),
  save("save_cash_balance", "balances", balance),
  save("save_cash_movement", "movements", movement),
]
