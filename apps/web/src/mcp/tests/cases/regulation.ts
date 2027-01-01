import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const id = crypto.randomUUID()
const regulation = {
  id,
  expected_revision: 1,
  kind: "overtime_agreement",
  title: "Overtime agreement",
  body: "Overtime is limited as agreed.",
  effective_from: "2027-04-01",
  effective_until: "2028-03-31",
  limits: [{ key: "monthly_overtime", label: "Monthly overtime", value: 45, unit: "hours" }],
  documents: [],
  renewal: null,
  amendment_summary: null,
  change: { type: "established", application_number: 9 },
  reason: "Approved",
}
const notice = {
  kind: "notified",
  revision: 2,
  occurred_on: "2027-03-25",
  method: "electronic",
  note: null,
}
const key = crypto.randomUUID()

export const regulationCases: ToolCase[] = [
  {
    tool: "regulation_records",
    args: { kind: "overtime_agreement", expires_by: "2028-03-31" },
    method: "GET",
    path: "/governance/regulations",
    query: { kind: "overtime_agreement", expires_by: "2028-03-31" },
  },
  {
    tool: "regulation_save",
    args: { idempotency_key: key, record: regulation },
    method: "POST",
    path: "/governance/regulations",
    body: regulation,
    headers: { "idempotency-key": key },
  },
  {
    tool: "regulation_effective",
    args: { on: "2027-05-01" },
    method: "GET",
    path: "/governance/regulations/effective",
    query: { on: "2027-05-01" },
  },
  {
    tool: "regulation_events",
    args: { id },
    method: "GET",
    path: `/governance/regulations/${id}/events`,
  },
  {
    tool: "regulation_event_record",
    args: { idempotency_key: key, id, record: notice },
    method: "POST",
    path: `/governance/regulations/${id}/events`,
    body: notice,
    headers: { "idempotency-key": key },
  },
  {
    tool: "regulation_acknowledgments",
    args: { id, coverage_revision: 2 },
    query: { coverage_revision: "2" },
    method: "GET",
    path: `/governance/regulations/${id}/acknowledgments`,
  },
  {
    tool: "regulation_acknowledge",
    args: { idempotency_key: key, id, record: { revision: 2 } },
    method: "POST",
    path: `/governance/regulations/${id}/acknowledgments`,
    body: { revision: 2 },
    headers: { "idempotency-key": key },
  },
]
