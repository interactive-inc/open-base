import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const key = crypto.randomUUID()
const limit = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  counterparty_id: crypto.randomUUID(),
  counterparty_revision: 1,
  counterparty_name: "Example Holdings",
  currency: "JPY",
  limit_minor: 1000000,
  effective_on: "2027-04-01",
  review_on: "2028-03-31",
  basis: "Paid on time for three years",
  status: "requested",
  application_number: null,
  reason: "Annual review",
}

export const creditLimitCases: ToolCase[] = [
  {
    tool: "list_credit_limits",
    args: { counterparty_id: limit.counterparty_id, status: "requested", search: "Example" },
    method: "GET",
    path: "/external/credit-limits",
    query: { counterparty_id: limit.counterparty_id, status: "requested", search: "Example" },
  },
  {
    tool: "get_effective_credit_limit",
    args: { counterparty_id: limit.counterparty_id, on: "2027-04-01" },
    method: "GET",
    path: "/external/credit-limits/effective",
    query: { counterparty_id: limit.counterparty_id, on: "2027-04-01" },
  },
  {
    tool: "save_credit_limit",
    args: { idempotency_key: key, record: limit },
    method: "POST",
    path: "/external/credit-limits",
    body: limit,
    headers: { "idempotency-key": key },
  },
]
