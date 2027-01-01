import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const id = crypto.randomUUID()
const key = crypto.randomUUID()
const employee = crypto.randomUUID()
const committee = {
  id,
  expected_revision: 0,
  kind: "safety_and_health",
  name: "Example committee",
  workplace: "Head office",
  members: [{ employee_id: employee, seat: "chair", recommended: false }],
  status: "active",
  reason: null,
}
const meeting = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  committee_id: id,
  held_on: "2027-04-01",
  recorded_on: "2027-04-02",
  attendee_employee_ids: [employee],
  opinions_and_measures: "Keep the aisles clear.",
  important_matters: null,
  minutes: null,
  notice: null,
  status: "recorded",
  reason: null,
}

export const committeeCases: ToolCase[] = [
  {
    tool: "list_safety_committees",
    args: { search: "Example" },
    method: "GET",
    path: "/safety/committees",
    query: { search: "Example" },
  },
  {
    tool: "save_safety_committee",
    args: { idempotency_key: key, record: committee },
    method: "POST",
    path: "/safety/committees",
    body: committee,
    headers: { "idempotency-key": key },
  },
  {
    tool: "list_safety_committee_meetings",
    args: { committee_id: id },
    method: "GET",
    path: "/safety/committees/meetings",
    query: { committee_id: id },
  },
  {
    tool: "save_safety_committee_meeting",
    args: { idempotency_key: key, record: meeting },
    method: "POST",
    path: "/safety/committees/meetings",
    body: meeting,
    headers: { "idempotency-key": key },
  },
]
