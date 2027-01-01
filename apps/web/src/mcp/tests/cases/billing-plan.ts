import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const key = crypto.randomUUID()
const plan = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Website renewal",
  basis: { type: "order", id: crypto.randomUUID() },
  counterparty: { id: crypto.randomUUID(), revision: 1, name: "Example Holdings" },
  currency: "JPY",
  price_basis: "exclusive",
  total_minor: 1000000,
  lines: [
    {
      number: 1,
      billing_on: "2027-04-30",
      due_on: "2027-05-31",
      amount_minor: 1000000,
      status: "planned",
      billed_on: null,
      reference: null,
    },
  ],
  change: { type: "planned" },
  reason: "Agreed with the customer",
}
const query = {
  counterparty_id: plan.counterparty.id,
  basis_id: plan.basis.id,
  billing_by: "2027-04-30",
  search: "Website",
}

export const billingPlanCases: ToolCase[] = [
  {
    tool: "list_billing_plans",
    args: query,
    method: "GET",
    path: "/accounting/billing-plans",
    query,
  },
  {
    tool: "save_billing_plan",
    args: { idempotency_key: key, record: plan },
    method: "POST",
    path: "/accounting/billing-plans",
    body: plan,
    headers: { "idempotency-key": key },
  },
]
