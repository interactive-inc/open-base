import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const meetingId = crypto.randomUUID()
const directorId = crypto.randomUUID()
const auditorId = crypto.randomUUID()
const itemId = crypto.randomUUID()
const writtenId = crypto.randomUUID()
const targetId = crypto.randomUUID()
const key = crypto.randomUUID()
const sha256 = "b".repeat(64)
const meeting = {
  id: meetingId,
  expected_revision: 0,
  body: "board",
  title: "Regular board meeting",
  held_on: "2027-06-25",
  opened_at: "10:00",
  closed_at: "11:00",
  place: "Head office meeting room",
  online_method: null,
  chair_attendee_id: directorId,
  attendees: [
    {
      id: directorId,
      kind: "director",
      office_assignment_id: "appointment-1",
      method: "in_person",
    },
    { id: auditorId, kind: "auditor", office_assignment_id: "appointment-2", method: "online" },
  ],
  agenda: [
    { id: itemId, number: 1, title: "Approve the budget", kind: "resolution", proposer: null },
  ],
  status: "held",
  reason: "Held as scheduled",
}
const result = {
  agenda_item_id: itemId,
  meeting_id: meetingId,
  expected_revision: 0,
  result: "adopted",
  votes: { for: 1, against: 0, abstained: 0 },
  special_interest_attendee_ids: [],
  summary: null,
  reason: "Recorded after the meeting",
}
const minutes = {
  meeting_id: meetingId,
  expected_revision: 0,
  status: "draft",
  form: "electronic",
  proceedings: "The budget was approved.",
  statements: null,
  author_attendee_id: directorId,
  notes: null,
  original: { attachment_id: crypto.randomUUID(), sha256 },
  correction_reason: null,
}
const signature = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  meeting_id: meetingId,
  minutes_revision: 1,
  attendee_id: auditorId,
  method: "electronic_signature",
  verification: {
    attachment_id: crypto.randomUUID(),
    sha256,
    outcome: "verified",
    verifier: "Example signature service",
    verified_at: "2027-06-26T09:00:00+09:00",
  },
  note: null,
}
const written = {
  id: writtenId,
  expected_revision: 0,
  body: "board",
  proposed_on: "2027-06-20",
  proposer: { kind: "director", office_assignment_id: "appointment-1" },
  subject: "Open a branch office",
  content: "Open a branch office in Example City.",
  targets: [{ id: targetId, kind: "director", office_assignment_id: "appointment-1" }],
  auditors: [],
  status: "proposed",
  reason: "Proposed by the representative director",
}
const consent = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  written_resolution_id: writtenId,
  proposal_revision: 1,
  target_id: targetId,
  kind: "consent",
  declared_at: "2027-06-21T10:00:00+09:00",
  form: "electronic",
  document: null,
  note: null,
}
const articles = {
  expected_revision: 0,
  board_written_resolution: true,
  effective_on: "2027-04-01",
  article_reference: "Article 25",
  document: null,
  reason: "Amended at the general meeting",
}
const inspection = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  target: { type: "minutes", meeting_id: meetingId },
  requester: { type: "creditor", name: "Example Lender" },
  kinds: ["inspection", "copy"],
  stated_reason: "To confirm the loan approval",
  received_on: "2027-06-28",
  court_permission: "Permission X",
  status: "received",
  responded_on: null,
  refusal_reason: null,
  note: null,
}

export const resolutionCases: ToolCase[] = [
  {
    tool: "resolution_meetings",
    args: { body: "board", status: "held" },
    method: "GET",
    path: "/governance/meetings",
    query: { body: "board", status: "held" },
  },
  {
    tool: "resolution_meeting_detail",
    args: { meeting_id: meetingId },
    method: "GET",
    path: `/governance/meetings/${meetingId}`,
  },
  {
    tool: "resolution_meeting_save",
    args: { idempotency_key: key, record: meeting },
    method: "POST",
    path: "/governance/meetings",
    body: meeting,
    headers: { "idempotency-key": key },
  },
  {
    tool: "resolution_result_record",
    args: { idempotency_key: key, record: result },
    method: "POST",
    path: `/governance/meetings/${meetingId}/resolutions`,
    body: result,
    headers: { "idempotency-key": key },
  },
  {
    tool: "resolution_minutes_save",
    args: { idempotency_key: key, record: minutes },
    method: "POST",
    path: `/governance/meetings/${meetingId}/minutes`,
    body: minutes,
    headers: { "idempotency-key": key },
  },
  {
    tool: "resolution_signature_record",
    args: { idempotency_key: key, record: signature },
    method: "POST",
    path: `/governance/meetings/${meetingId}/signatures`,
    body: signature,
    headers: { "idempotency-key": key },
  },
  {
    tool: "resolution_written_records",
    args: { body: "board", limit: 10 },
    method: "GET",
    path: "/governance/written-resolutions",
    query: { body: "board", limit: "10" },
  },
  {
    tool: "resolution_written_detail",
    args: { written_resolution_id: writtenId },
    method: "GET",
    path: `/governance/written-resolutions/${writtenId}`,
  },
  {
    tool: "resolution_written_save",
    args: { idempotency_key: key, record: written },
    method: "POST",
    path: "/governance/written-resolutions",
    body: written,
    headers: { "idempotency-key": key },
  },
  {
    tool: "resolution_consent_record",
    args: { idempotency_key: key, record: consent },
    method: "POST",
    path: `/governance/written-resolutions/${writtenId}/consents`,
    body: consent,
    headers: { "idempotency-key": key },
  },
  {
    tool: "resolution_articles",
    args: {},
    method: "GET",
    path: "/governance/resolution-articles",
  },
  {
    tool: "resolution_articles_save",
    args: { idempotency_key: key, record: articles },
    method: "POST",
    path: "/governance/resolution-articles",
    body: articles,
    headers: { "idempotency-key": key },
  },
  {
    tool: "resolution_inspections",
    args: { id: inspection.id, history: true },
    method: "GET",
    path: "/governance/resolution-inspections",
    query: { id: inspection.id, history: "true" },
  },
  {
    tool: "resolution_inspection_save",
    args: { idempotency_key: key, record: inspection },
    method: "POST",
    path: "/governance/resolution-inspections",
    body: inspection,
    headers: { "idempotency-key": key },
  },
]
