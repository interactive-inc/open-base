import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const incidentId = crypto.randomUUID()
const key = crypto.randomUUID()
const incident = {
  id: incidentId,
  expected_revision: 0,
  title: "Misdirected email",
  summary: "An order confirmation was sent to the wrong address.",
  kind: "mis_sending",
  discovered_at: "2027-04-10T00:00:00.000Z",
  discoverer: { type: "text", description: "Reported by the recipient" },
  assignee_employee_id: null,
  affected_records: [{ owner: "external/person", id: crypto.randomUUID(), revision: 1 }],
  affected_people: { estimate: 1, basis: "One recipient" },
  categories: {
    special_care: false,
    financial_damage: false,
    unlawful_purpose: false,
    over_thousand: false,
  },
  status: "open",
  reason: "Discovered",
}
const entry = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  incident_id: incidentId,
  kind: "containment",
  occurred_at: "2027-04-10T01:00:00.000Z",
  body: "Asked the recipient to delete the email.",
  evidence: [{ type: "audit_event", id: crypto.randomUUID() }],
  corrects_id: null,
}
const judgment = {
  incident_id: incidentId,
  expected_revision: 0,
  incident_revision: 1,
  result: "not_reportable",
  judged_at: "2027-04-10T02:00:00.000Z",
  facts: "One recipient, no special-care data.",
  evidence: [],
  reason: null,
}
const report = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  incident_id: incidentId,
  kind: "person_notice",
  recipient: { type: "affected_people", description: "By email" },
  sent_at: "2027-04-10T03:00:00.000Z",
  content: { type: "text_hash", sha256: "a".repeat(64) },
  note: null,
  corrects_id: null,
}

export const incidentCases: ToolCase[] = [
  {
    tool: "list_data_incidents",
    args: { status: "open", kind: "leak" },
    method: "GET",
    path: "/compliance/incidents",
    query: { status: "open", kind: "leak" },
  },
  {
    tool: "get_data_incident",
    args: { incident_id: incidentId },
    method: "GET",
    path: `/compliance/incidents/${incidentId}`,
  },
  {
    tool: "save_data_incident",
    args: { idempotency_key: key, record: incident },
    method: "POST",
    path: "/compliance/incidents",
    body: incident,
    headers: { "idempotency-key": key },
  },
  {
    tool: "list_data_incident_entries",
    args: { incident_id: incidentId, limit: 10 },
    method: "GET",
    path: `/compliance/incidents/${incidentId}/entries`,
    query: { limit: "10" },
  },
  {
    tool: "append_data_incident_entry",
    args: { idempotency_key: key, record: entry },
    method: "POST",
    path: `/compliance/incidents/${incidentId}/entries`,
    body: entry,
    headers: { "idempotency-key": key },
  },
  {
    tool: "save_data_incident_judgment",
    args: { idempotency_key: key, record: judgment },
    method: "POST",
    path: `/compliance/incidents/${incidentId}/judgments`,
    body: judgment,
    headers: { "idempotency-key": key },
  },
  {
    tool: "record_data_incident_report",
    args: { idempotency_key: key, record: report },
    method: "POST",
    path: `/compliance/incidents/${incidentId}/reports`,
    body: report,
    headers: { "idempotency-key": key },
  },
  {
    tool: "remind_data_incident_assignee",
    args: { incident_id: incidentId, record: { deadline: "final" } },
    method: "POST",
    path: `/compliance/incidents/${incidentId}/reminders`,
    body: { deadline: "final" },
  },
  {
    tool: "list_data_incident_deadlines",
    args: { within_days: 5, needs_assignment: true },
    method: "GET",
    path: "/compliance/incident-deadlines",
    query: { within_days: "5", needs_assignment: "true" },
  },
]
