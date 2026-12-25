import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const stage = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "First meeting",
  outcome: "open",
  probability: 10,
  position: 1,
  status: "active",
}
const opportunity = {
  id: crypto.randomUUID(),
  name: "Example",
  customer_id: null,
  stage_id: stage.id,
  close_on: null,
  amount_yen: 120000,
  owner_employee_id: "employee-1",
  organization_unit_id: "unit-1",
  stakeholders: [{ person_id: crypto.randomUUID(), role: "Buyer" }],
  expected_revision: 0,
  reason: "Register",
}
const activity = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Call",
  channel: "call",
  status: "done",
  outcome: "connected",
  owner_employee_id: null,
  activity_on: "2026-01-01",
  starts_at: null,
  ends_at: null,
  location: null,
  references: [{ type: "opportunity", id: opportunity.id }],
  notes: "Discuss next steps",
}
const priceList = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Wholesale",
  status: "active",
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
const purchase = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Website build",
  purpose: "Renew the company website",
  counterparty_id: crypto.randomUUID(),
  counterparty_revision: 1,
  counterparty_name: "Supplier",
  contract: null,
  kind: "program",
  currency: "JPY",
  lines: [
    { description: "Build", quantity: 1, unit: null, unit_minor: 500000, amount_minor: 500000 },
  ],
  total_minor: 500000,
  scale: {
    self_capital_yen: null,
    self_employees: null,
    supplier_capital_yen: null,
    supplier_employees: null,
    supplier_declared_on: null,
    supplier_declaration: null,
  },
  notice: null,
  receipts: [],
  inspections: [],
  nonconformities: [],
  negotiations: [],
  payment: null,
  status: "requested",
  change: { type: "requested" },
  reason: "Need a new website",
}
export const commerceCases: ToolCase[] = [
  {
    tool: "counterparty_records",
    args: { owner_employee_id: "employee-1" },
    method: "GET",
    path: "/external/counterparties",
    query: { owner_employee_id: "employee-1" },
  },
  {
    tool: "counterparty_delete",
    args: { id: opportunity.id, expected_revision: 1 },
    method: "DELETE",
    path: `/external/counterparties/${opportunity.id}`,
    query: { expected_revision: "1" },
  },
  {
    tool: "contract_records",
    args: { due_by: "2027-03-31" },
    method: "GET",
    path: "/commerce/contracts",
    query: { due_by: "2027-03-31" },
  },
  {
    tool: "opportunity_records",
    args: { stage_id: stage.id, owner_employee_id: "employee-1", organization_unit_id: "unit-1" },
    method: "GET",
    path: "/commerce/opportunities",
    query: { stage_id: stage.id, owner_employee_id: "employee-1", organization_unit_id: "unit-1" },
  },
  {
    tool: "quotation_records",
    args: { opportunity_id: opportunity.id },
    method: "GET",
    path: "/commerce/quotations",
    query: { opportunity_id: opportunity.id },
  },
  {
    tool: "activity_records",
    args: {
      references: [
        { type: "person", id: opportunity.id },
        { type: "opportunity", id: opportunity.id },
      ],
      status: "planned",
    },
    rejectedArgs: [{ references: [] }, { references: [{ type: "offering", id: opportunity.id }] }],
    method: "GET",
    path: "/commerce/activities",
    query: {
      reference: [`person:${opportunity.id}`, `opportunity:${opportunity.id}`],
      status: "planned",
    },
  },
  {
    tool: "activity_summary",
    args: {
      references: [
        { type: "lead", id: opportunity.id },
        { type: "campaign", id: opportunity.id },
      ],
      from: "2026-01-01",
    },
    rejectedArgs: [{ references: [] }],
    method: "GET",
    path: "/commerce/activities/summaries",
    query: {
      reference: [`lead:${opportunity.id}`, `campaign:${opportunity.id}`],
      from: "2026-01-01",
    },
  },
  {
    tool: "activity_counts",
    args: { from: "2026-01-01", to: "2026-01-31" },
    method: "GET",
    path: "/commerce/activities/counts",
    query: { from: "2026-01-01", to: "2026-01-31" },
  },
  {
    tool: "purchase_records",
    args: { due_by: "2026-08-31" },
    method: "GET",
    path: "/commerce/purchases",
    query: { due_by: "2026-08-31" },
  },
]
for (const [name, path, record] of [
  ["opportunity", "/commerce/opportunities", opportunity],
  ["opportunity_stage", "/commerce/opportunities/stages", stage],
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
  ["price_list", "/catalog/price-lists", priceList],
  ["contract", "/commerce/contracts", contract],
  ["purchase", "/commerce/purchases", purchase],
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

const offeringId = crypto.randomUUID()
commerceCases.push({
  tool: "offering_delete",
  args: { id: offeringId, expected_revision: 2 },
  method: "DELETE",
  path: `/catalog/offerings/${offeringId}`,
  query: { expected_revision: "2" },
})
for (const [name, path, record] of [
  ["opportunity", "/commerce/opportunities", opportunity],
  ["opportunity_stage", "/commerce/opportunities/stages", stage],
  ["activity", "/commerce/activities", activity],
  ["price_list", "/catalog/price-lists", priceList],
] as const) {
  commerceCases.push({
    tool: name + "_delete",
    args: { id: record.id, expected_revision: 1 },
    method: "DELETE",
    path: `${path}/${record.id}`,
    query: { expected_revision: "1" },
  })
}
