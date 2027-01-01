import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const key = crypto.randomUUID()
const schedule = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Website renewal",
  basis: { type: "order", id: crypto.randomUUID(), line_number: 1 },
  counterparty: { id: crypto.randomUUID(), revision: 1, name: "Example Holdings" },
  currency: "JPY",
  price_basis: "exclusive",
  total_minor: 1000000,
  lines: [
    { month: "2027-04", amount_minor: 400000, status: "planned", recorded_on: null },
    { month: "2027-05", amount_minor: 600000, status: "planned", recorded_on: null },
  ],
  change: { type: "planned" },
  reason: "Agreed with the customer",
}
const query = {
  counterparty_id: schedule.counterparty.id,
  basis_id: schedule.basis.id,
  from: "2027-04",
  to: "2027-05",
  status: "planned",
  search: "Website",
}
const range = { from: "2027-04", to: "2028-03", counterparty_id: schedule.counterparty.id }

export const revenueScheduleCases: ToolCase[] = [
  {
    tool: "list_revenue_schedules",
    args: query,
    method: "GET",
    path: "/accounting/revenue-schedules",
    query,
  },
  {
    tool: "get_revenue_schedule_totals",
    args: range,
    method: "GET",
    path: "/accounting/revenue-schedules/totals",
    query: range,
  },
  {
    tool: "get_revenue_schedule_totals",
    args: { from: "2027-04", to: "2027-04", reconcile: "journal" },
    method: "GET",
    path: "/accounting/revenue-schedules/totals",
    query: { from: "2027-04", to: "2027-04", reconcile: "journal" },
  },
  {
    tool: "save_revenue_schedule",
    args: { idempotency_key: key, record: schedule },
    method: "POST",
    path: "/accounting/revenue-schedules",
    body: schedule,
    headers: { "idempotency-key": key },
  },
]
