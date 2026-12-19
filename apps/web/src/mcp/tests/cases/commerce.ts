import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const opportunity = {
  id: crypto.randomUUID(),
  name: "Example",
  customer_id: null,
  stage: "lead",
  expected_close_on: null,
  expected_revision: 0,
  reason: "Register",
}
const activity = {
  id: crypto.randomUUID(),
  opportunity_id: opportunity.id,
  name: "Call",
  channel: "call",
  occurred_at: "2026-01-01T00:00:00Z",
  notes: "Discuss next steps",
  status: "recorded",
  expected_revision: 0,
  reason: "Record",
}
const quotation = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Example",
  opportunity_id: opportunity.id,
  customer_id: crypto.randomUUID(),
  customer_name: "Buyer",
  customer_revision: 1,
  valid_through: "2030-01-01",
  currency: "JPY",
  lines: [
    {
      offering_id: crypto.randomUUID(),
      offering_name: "Example",
      offering_revision: 1,
      quantity: 2,
      unit_minor: 100,
      discount_minor: 10,
    },
  ],
  total_minor: 190,
  status: "draft",
  terms: "One delivery",
  reason: "Prepare",
}
const contract = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Maintenance",
  reference: null,
  counterparty_id: crypto.randomUUID(),
  counterparty_revision: 1,
  counterparty_name: "Buyer",
  counterparty_role: "customer",
  kind: "quasi_mandate",
  consumer: false,
  formation: "electronic",
  concluded_on: "2026-03-20",
  starts_on: "2026-04-01",
  ends_on: "2027-03-31",
  renewal: { type: "automatic", term_months: 12, notice_days: 30 },
  termination_notice_days: 60,
  pricing: { method: "recurring", currency: "JPY", amount_minor: 50000, interval: "monthly" },
  pricing_note: null,
  obligations: [],
  terms: "Monthly maintenance",
  documents: [],
  status: "active",
  termination: null,
  change: { type: "concluded" },
  reason: "Signed",
}
export const commerceCases: ToolCase[] = [
  {
    tool: "contract_records",
    args: { due_by: "2027-03-31" },
    method: "GET",
    path: "/commerce/contracts",
    query: { due_by: "2027-03-31" },
  },
]
for (const [name, path, record] of [
  ["opportunity", "/commerce/opportunities", opportunity],
  [
    "order",
    "/commerce/orders",
    {
      id: crypto.randomUUID(),
      expected_revision: 0,
      quotation_id: quotation.id,
      quotation_revision: 2,
      application_number: 1,
      confirmation_reference: "CONF-01",
      status: "confirmed",
      reason: "Received",
    },
  ],
  ["quotation", "/commerce/quotations", quotation],
  ["contract", "/commerce/contracts", contract],
  ["activity", "/commerce/activities", activity],
] as const) {
  const key = crypto.randomUUID()
  commerceCases.push(
    {
      tool: name + "_records",
      args: { id: record.id },
      method: "GET",
      path,
      query: { id: record.id },
    },
    {
      tool: name + "_save",
      args: { idempotency_key: key, record },
      method: "POST",
      path,
      body: record,
      headers: { "idempotency-key": key },
    },
  )
}
