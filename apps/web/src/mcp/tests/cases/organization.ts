import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const organizationId = crypto.randomUUID()
const departmentId = crypto.randomUUID()
const key = crypto.randomUUID()
const organization = {
  id: organizationId,
  expected_revision: 0,
  name: "Example Holdings",
  aliases: ["Example"],
  corporate_number: "9999999999990",
  website: "https://example.com",
  region: "Tokyo",
  industry: "Printing",
  employee_count: 30,
  capital_yen: 10_000_000,
  established_year: 1998,
  status: "active",
  reason: "Register",
}
const department = {
  id: departmentId,
  expected_revision: 0,
  organization_id: organizationId,
  periods: [{ starts_on: "2027-04-01", ends_on: null, name: "Purchasing", parent_id: null }],
  ending: null,
  reason: "Register",
}
const note = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  organization_id: organizationId,
  department_id: departmentId,
  body: "Decisions go through the purchasing manager.",
  status: "active",
  reason: "Meeting memo",
}
const relation = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  from_organization_id: organizationId,
  to_organization_id: crypto.randomUUID(),
  kind: "member_of",
  starts_on: "2027-04-01",
  ends_on: null,
  note: null,
}
const registration = {
  name: "Example Holdings",
  aliases: ["Example"],
  links: [{ kind: "crm-account", id: "A-1" }],
  reason: "Imported from the CRM",
}
const root = "/external/organizations"

export const organizationCases: ToolCase[] = [
  {
    tool: "external_organization_records",
    args: { ids: [organizationId], search: "Example" },
    rejectedArgs: [{ ids: [] }],
    method: "GET",
    path: root,
    query: { ids: organizationId, search: "Example" },
  },
  {
    tool: "external_organization_save",
    args: { idempotency_key: key, record: organization },
    method: "POST",
    path: root,
    body: organization,
    headers: { "idempotency-key": key },
  },
  {
    tool: "external_organization_records",
    args: { link_kind: "crm-account", link_id: "A-1" },
    method: "GET",
    path: root,
    query: { link_kind: "crm-account", link_id: "A-1" },
  },
  {
    tool: "external_organization_records",
    args: {
      region: "Tokyo",
      industry: "Printing",
      min_employee_count: 30,
      max_employee_count: 300,
      without_counterparty: true,
      without_open_lead: true,
    },
    method: "GET",
    path: root,
    query: {
      region: "Tokyo",
      industry: "Printing",
      min_employee_count: "30",
      max_employee_count: "300",
      without_counterparty: "true",
      without_open_lead: "true",
    },
  },
  {
    tool: "external_organization_register",
    args: { idempotency_key: key, registration },
    method: "POST",
    path: `${root}/registrations`,
    body: registration,
    headers: { "idempotency-key": key },
  },
  {
    tool: "external_organization_department_records",
    args: { organization_id: organizationId, search: "Purchasing" },
    method: "GET",
    path: `${root}/${organizationId}/departments`,
    query: { search: "Purchasing" },
  },
  {
    tool: "external_organization_department_save",
    args: { idempotency_key: key, record: department },
    method: "POST",
    path: `${root}/${organizationId}/departments`,
    body: department,
    headers: { "idempotency-key": key },
  },
  {
    tool: "external_organization_chart",
    args: { organization_id: organizationId, on: "2027-05-01" },
    method: "GET",
    path: `${root}/${organizationId}/chart`,
    query: { on: "2027-05-01" },
  },
  {
    tool: "external_organization_note_records",
    args: { organization_id: organizationId, department_id: departmentId },
    method: "GET",
    path: `${root}/${organizationId}/notes`,
    query: { department_id: departmentId },
  },
  {
    tool: "external_organization_note_save",
    args: { idempotency_key: key, record: note },
    method: "POST",
    path: `${root}/${organizationId}/notes`,
    body: note,
    headers: { "idempotency-key": key },
  },
  {
    tool: "external_organization_delete",
    args: { id: organizationId, expected_revision: 1 },
    method: "DELETE",
    path: `${root}/${organizationId}`,
    query: { expected_revision: "1" },
  },
  {
    tool: "external_organization_department_delete",
    args: { organization_id: organizationId, id: departmentId, expected_revision: 1 },
    method: "DELETE",
    path: `${root}/${organizationId}/departments/${departmentId}`,
    query: { expected_revision: "1" },
  },
  {
    tool: "external_organization_note_delete",
    args: { organization_id: organizationId, id: note.id, expected_revision: 1 },
    method: "DELETE",
    path: `${root}/${organizationId}/notes/${note.id}`,
    query: { expected_revision: "1" },
  },
  {
    tool: "external_organization_relation_records",
    args: { organization_id: organizationId, kind: "member_of", on: "2027-05-01" },
    method: "GET",
    path: `${root}/relations`,
    query: { organization_id: organizationId, kind: "member_of", on: "2027-05-01" },
  },
  {
    tool: "external_organization_relation_save",
    args: { idempotency_key: key, record: relation },
    rejectedArgs: [
      { idempotency_key: key, record: { ...relation, ends_on: "2027-04-01" } },
      { idempotency_key: key, record: { ...relation, to_organization_id: organizationId } },
    ],
    method: "POST",
    path: `${root}/relations`,
    body: relation,
    headers: { "idempotency-key": key },
  },
  {
    tool: "external_organization_relation_delete",
    args: { id: relation.id, expected_revision: 1 },
    method: "DELETE",
    path: `${root}/relations/${relation.id}`,
    query: { expected_revision: "1" },
  },
]
