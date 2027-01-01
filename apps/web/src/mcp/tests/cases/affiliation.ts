import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const affiliationId = crypto.randomUUID()
const personId = crypto.randomUUID()
const organizationId = crypto.randomUUID()
const key = crypto.randomUUID()
const affiliation = {
  id: affiliationId,
  expected_revision: 0,
  person_id: personId,
  organization_id: organizationId,
  department_id: null,
  department_name: "Purchasing",
  title: "Purchasing manager",
  starts_on: "2027-04-01",
  ends_on: null,
  ending: null,
  status: "active",
  reason: "Exchanged cards",
}
const role = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  affiliation_id: affiliationId,
  role: "approver",
  evidence: "self_reported",
  checked_on: "2027-04-02",
  status: "active",
  reason: "Meeting",
}
const note = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  affiliation_id: affiliationId,
  body: "Approves purchases up to the department budget.",
  status: "active",
  reason: "Meeting memo",
}

export const affiliationCases: ToolCase[] = [
  {
    tool: "list_external_affiliations",
    args: { person_id: personId },
    method: "GET",
    path: "/external/affiliations",
    query: { person_id: personId },
  },
  {
    tool: "save_external_affiliation",
    args: { idempotency_key: key, record: affiliation },
    method: "POST",
    path: "/external/affiliations",
    body: affiliation,
    headers: { "idempotency-key": key },
  },
  {
    tool: "list_external_affiliation_roles",
    args: { affiliation_id: affiliationId },
    method: "GET",
    path: `/external/affiliations/${affiliationId}/roles`,
  },
  {
    tool: "save_external_affiliation_role",
    args: { idempotency_key: key, record: role },
    method: "POST",
    path: `/external/affiliations/${affiliationId}/roles`,
    body: role,
    headers: { "idempotency-key": key },
  },
  {
    tool: "list_external_affiliation_notes",
    args: { affiliation_id: affiliationId },
    method: "GET",
    path: `/external/affiliations/${affiliationId}/notes`,
  },
  {
    tool: "save_external_affiliation_note",
    args: { idempotency_key: key, record: note },
    method: "POST",
    path: `/external/affiliations/${affiliationId}/notes`,
    body: note,
    headers: { "idempotency-key": key },
  },
  {
    tool: "delete_external_affiliation",
    args: { id: affiliationId, expected_revision: 1 },
    method: "DELETE",
    path: `/external/affiliations/${affiliationId}`,
    query: { expected_revision: "1" },
  },
  {
    tool: "delete_external_affiliation_role",
    args: { affiliation_id: affiliationId, id: role.id, expected_revision: 1 },
    method: "DELETE",
    path: `/external/affiliations/${affiliationId}/roles/${role.id}`,
    query: { expected_revision: "1" },
  },
  {
    tool: "delete_external_affiliation_note",
    args: { affiliation_id: affiliationId, id: note.id, expected_revision: 1 },
    method: "DELETE",
    path: `/external/affiliations/${affiliationId}/notes/${note.id}`,
    query: { expected_revision: "1" },
  },
]
