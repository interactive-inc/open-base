import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const key = crypto.randomUUID()
const screening = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  subject: { type: "organization", id: crypto.randomUUID() },
  status: "completed",
  result: "clear",
  checked_on: "2027-04-01",
  valid_until: "2028-03-31",
  method: "Public records",
  note: null,
  reason: "New deal",
}

export const screeningCases: ToolCase[] = [
  {
    tool: "screening_records",
    args: { organization_id: screening.subject.id, status: "completed" },
    method: "GET",
    path: "/external/screenings",
    query: { organization_id: screening.subject.id, status: "completed" },
  },
  {
    tool: "screening_save",
    args: { idempotency_key: key, record: screening },
    method: "POST",
    path: "/external/screenings",
    body: screening,
    headers: { "idempotency-key": key },
  },
  {
    tool: "screening_delete",
    args: { id: screening.id, expected_revision: 1 },
    method: "DELETE",
    path: `/external/screenings/${screening.id}`,
    query: { expected_revision: "1" },
  },
]
