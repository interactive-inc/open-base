import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const key = crypto.randomUUID()
const lead = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  company_name: "Example Holdings",
  organization_id: null,
  person_name: "Alex Example",
  person_id: null,
  department: null,
  title: null,
  phone: "03-0000-0000",
  mobile_phone: null,
  fax: null,
  email: "you@example.com",
  address: { postal_code: null, region: "Tokyo", city: null, lines: [] },
  website: null,
  industry: null,
  employee_count: 120,
  source: "Trade show",
  acquired_on: "2027-04-01",
  status: "new",
  excluded_reason: null,
  duplicate_of_id: null,
  call_refusal: null,
  marketing_email: null,
  owner_employee_id: null,
  note: null,
}

const conversion = {
  expected_revision: 1,
  organization_id: null,
  corporate_number: null,
  allow_similar_organization: true,
  person_id: crypto.randomUUID(),
  opportunity: {
    name: "First order",
    stage_id: crypto.randomUUID(),
    close_on: null,
    amount_yen: 300_000,
    owner_employee_id: null,
    organization_unit_id: null,
    campaign_id: null,
  },
}

export const leadCases: ToolCase[] = [
  {
    tool: "lead_records",
    args: {
      ids: [lead.id],
      unassigned: true,
      region: "Tokyo",
      min_employee_count: 100,
      after: lead.id,
    },
    rejectedArgs: [{ ids: [] }],
    method: "GET",
    path: "/marketing/leads",
    query: {
      ids: lead.id,
      unassigned: "true",
      region: "Tokyo",
      min_employee_count: "100",
      after: lead.id,
    },
  },
  {
    tool: "lead_save",
    args: { idempotency_key: key, record: lead },
    method: "POST",
    path: "/marketing/leads",
    body: lead,
    headers: { "idempotency-key": key },
  },
  {
    tool: "lead_convert",
    args: { id: lead.id, idempotency_key: key, conversion },
    rejectedArgs: [
      { id: lead.id, idempotency_key: key, conversion: { ...conversion, expected_revision: 0 } },
      {
        id: lead.id,
        idempotency_key: key,
        conversion: {
          ...conversion,
          organization_id: crypto.randomUUID(),
          corporate_number: "9999999999990",
        },
      },
    ],
    method: "POST",
    path: `/marketing/leads/${lead.id}/conversion`,
    body: conversion,
    headers: { "idempotency-key": key },
  },
  {
    tool: "lead_delete",
    args: { id: lead.id, expected_revision: 1 },
    method: "DELETE",
    path: `/marketing/leads/${lead.id}`,
    query: { expected_revision: "1" },
  },
]
