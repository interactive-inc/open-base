import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const profile = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Example Company",
  subject: { type: "self" },
  taxable: "taxable",
  registrations: [{ number: "T1234567890123", effective_on: "2023-10-01", expires_on: null }],
  confirmation: null,
  invoice_rounding: "floor",
  status: "active",
  change: { type: "registered" },
  reason: "Register",
}
const invoice = {
  currency: "JPY",
  price_basis: "exclusive",
  lines: [
    {
      category: "reduced_food",
      amount_minor: 1000,
      taxed_on: "2027-04-01",
      date_basis: "delivery",
      transitional: null,
    },
  ],
}
const deduction = {
  category: "standard",
  taxed_on: "2027-04-01",
  inclusive_minor: 11000,
  supplier: "unregistered",
  records_kept: true,
  period: { starts_on: "2027-04-01", prior_inclusive_minor: 0 },
}
const key = crypto.randomUUID()

export const taxCases: ToolCase[] = [
  {
    tool: "list_consumption_tax_profiles",
    args: { search: "T1234567890123" },
    method: "GET",
    path: "/accounting/taxes/profiles",
    query: { search: "T1234567890123" },
  },
  {
    tool: "save_consumption_tax_profile",
    args: { idempotency_key: key, record: profile },
    method: "POST",
    path: "/accounting/taxes/profiles",
    body: profile,
    headers: { "idempotency-key": key },
  },
  {
    tool: "calculate_consumption_tax",
    args: invoice,
    method: "POST",
    path: "/accounting/taxes/calculations",
    body: invoice,
  },
  {
    tool: "get_purchase_tax_deduction",
    args: deduction,
    method: "POST",
    path: "/accounting/taxes/deductions",
    body: deduction,
  },
  {
    tool: "list_consumption_tax_rules",
    args: { on: "2027-04-01" },
    method: "GET",
    path: "/accounting/taxes/rules",
    query: { on: "2027-04-01" },
  },
]
