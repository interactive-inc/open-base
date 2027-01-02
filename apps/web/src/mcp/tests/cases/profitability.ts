import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const key = crypto.randomUUID()
const id = crypto.randomUUID()
const rate = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  project_id: id,
  hourly_yen: 6000,
  effective_on: "2027-04-01",
  status: "active",
  reason: "Agreed for this project",
}
const period = { id, from: "2027-04-01", to: "2027-04-30" }

export const profitabilityCases: ToolCase[] = [
  {
    tool: "list_project_profits",
    args: { id, status: "active" },
    method: "GET",
    path: "/accounting/profitability/projects",
    query: { id, status: "active" },
  },
  {
    tool: "list_offering_profits",
    args: period,
    method: "GET",
    path: "/accounting/profitability/offerings",
    query: period,
  },
  {
    tool: "list_labor_rates",
    args: { project_id: id, search: "Agreed" },
    method: "GET",
    path: "/accounting/profitability/labor-rates",
    query: { project_id: id, search: "Agreed" },
  },
  {
    tool: "save_labor_rate",
    args: { idempotency_key: key, record: rate },
    method: "POST",
    path: "/accounting/profitability/labor-rates",
    body: rate,
    headers: { "idempotency-key": key },
  },
]
