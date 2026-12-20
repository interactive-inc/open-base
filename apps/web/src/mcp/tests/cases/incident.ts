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
    tool: "compliance_incident_records",
    args: { status: "open", kind: "leak" },
    method: "GET",
    path: "/compliance/incidents",
    query: { status: "open", kind: "leak" },
  },
  {
    tool: "compliance_incident_detail",
    args: { incident_id: incidentId },
    method: "GET",
    path: `/compliance/incidents/${incidentId}`,
  },
  {
    tool: "compliance_incident_save",
    args: { idempotency_key: key, record: incident },
    method: "POST",
    path: "/compliance/incidents",
    body: incident,
    headers: { "idempotency-key": key },
  },
  {
    tool: "compliance_incident_entries",
    args: { incident_id: incidentId, limit: 10 },
    method: "GET",
    path: `/compliance/incidents/${incidentId}/entries`,
    query: { limit: "10" },
  },
  {
    tool: "compliance_incident_entry_append",
    args: { idempotency_key: key, record: entry },
    method: "POST",
    path: `/compliance/incidents/${incidentId}/entries`,
    body: entry,
    headers: { "idempotency-key": key },
  },
  {
    tool: "compliance_incident_judgment_save",
    args: { idempotency_key: key, record: judgment },
    method: "POST",
    path: `/compliance/incidents/${incidentId}/judgments`,
    body: judgment,
    headers: { "idempotency-key": key },
  },
  {
    tool: "compliance_incident_report_record",
    args: { idempotency_key: key, record: report },
    method: "POST",
    path: `/compliance/incidents/${incidentId}/reports`,
    body: report,
    headers: { "idempotency-key": key },
  },
  {
    tool: "compliance_incident_remind",
    args: { incident_id: incidentId, record: { deadline: "final" } },
    method: "POST",
    path: `/compliance/incidents/${incidentId}/reminders`,
    body: { deadline: "final" },
  },
  {
    tool: "compliance_incident_deadlines",
    args: { within_days: 5 },
    method: "GET",
    path: "/compliance/incident-deadlines",
    query: { within_days: "5" },
  },
]
