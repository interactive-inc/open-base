import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const id = crypto.randomUUID()
const key = crypto.randomUUID()
const employee = crypto.randomUUID()
const accident = {
  id,
  expected_revision: 0,
  employee_id: employee,
  occurred_at: "2027-04-01T10:00:00+09:00",
  place: "Example warehouse",
  circumstances: "Slipped on a wet floor.",
  outcome: "no_absence",
  absence_days: null,
  document: null,
  recorded_on: "2027-04-01",
  status: "recorded",
  reason: null,
}
const report = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  kind: "without_delay",
  accident_ids: [id],
  quarter: null,
  submitted_on: "2027-04-02",
  reference: "Example 1",
  document: null,
  recorded_on: "2027-04-02",
  status: "recorded",
  reason: null,
}

export const accidentCases: ToolCase[] = [
  {
    tool: "accident_records",
    args: { employee_id: employee },
    method: "GET",
    path: "/safety/accidents",
    query: { employee_id: employee },
  },
  {
    tool: "accident_save",
    args: { idempotency_key: key, record: accident },
    method: "POST",
    path: "/safety/accidents",
    body: accident,
    headers: { "idempotency-key": key },
  },
  {
    tool: "accident_report_records",
    args: { accident_id: id },
    method: "GET",
    path: "/safety/accidents/reports",
    query: { accident_id: id },
  },
  {
    tool: "accident_report_save",
    args: { idempotency_key: key, record: report },
    method: "POST",
    path: "/safety/accidents/reports",
    body: report,
    headers: { "idempotency-key": key },
  },
]
