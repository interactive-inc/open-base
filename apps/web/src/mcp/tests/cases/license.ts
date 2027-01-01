import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const id = crypto.randomUUID()
const license = {
  id,
  expected_revision: 0,
  name: "Example Editor",
  unit: "Business plan, per user",
  seats: 10,
  renews_on: "2027-04-01",
  owner_id: crypto.randomUUID(),
  contract: null,
  action: "register",
  reason: "Subscribed",
}
const assignment = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  license_id: id,
  employee_id: crypto.randomUUID(),
  assigned_on: "2027-01-05",
  revoked_on: null,
  reason: "Joined the team",
}
const key = crypto.randomUUID()

export const licenseCases: ToolCase[] = [
  {
    tool: "list_software_licenses",
    args: { renews_by: "2027-04-30", limit: 10 },
    method: "GET",
    path: "/asset/licenses",
    query: { renews_by: "2027-04-30", limit: "10" },
  },
  {
    tool: "save_software_license",
    args: { idempotency_key: key, record: license },
    method: "POST",
    path: "/asset/licenses",
    body: license,
    headers: { "idempotency-key": key },
  },
  {
    tool: "list_license_assignments",
    args: { license_id: id, active: true },
    method: "GET",
    path: "/asset/licenses/assignments",
    query: { license_id: id, active: "true" },
  },
  {
    tool: "save_license_assignment",
    args: { idempotency_key: key, record: assignment },
    method: "POST",
    path: "/asset/licenses/assignments",
    body: assignment,
    headers: { "idempotency-key": key },
  },
  {
    tool: "delete_software_license",
    args: { id, expected_revision: 2 },
    method: "DELETE",
    path: `/asset/licenses/${id}`,
    query: { expected_revision: "2" },
  },
  {
    tool: "delete_license_assignment",
    args: { id: assignment.id, expected_revision: 1 },
    method: "DELETE",
    path: `/asset/licenses/assignments/${assignment.id}`,
    query: { expected_revision: "1" },
  },
]
