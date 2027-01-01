import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const requestId = crypto.randomUUID()
const personId = crypto.randomUUID()
const key = crypto.randomUUID()
const request = {
  id: requestId,
  expected_revision: 0,
  kind: "disclosure",
  requester: { type: "person", person_id: personId },
  agent: null,
  scope: { description: "Records about my orders", categories: ["contact"] },
  received_at: "2027-04-10T00:00:00.000Z",
  due_on: "2027-04-24",
  status: "received",
  proposal: null,
  response: null,
  reason: "Received by mail",
}
const verification = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  request_id: requestId,
  subject: "requester",
  method: "mailed_document",
  result: "verified",
  verified_at: "2027-04-11T00:00:00.000Z",
  note: "Copy of an identity document",
}
const action = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  request_id: requestId,
  action: {
    kind: "suspension",
    scope: "use",
    categories: ["contact"],
    description: "Stop sending newsletters",
    effective_on: "2027-04-12",
  },
}
const disclosure = { id: crypto.randomUUID(), request_id: requestId, sources: ["inquiry"] }
const erasure = {
  id: crypto.randomUUID(),
  request_id: requestId,
  target: { type: "other", owner: "Paper archive", description: "Order forms" },
  blocked: { reason_kind: "statutory_retention", detail: "Kept as tax records" },
}
const provision = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  direction: "provided",
  counterparty: { type: "text", name: "Example Logistics", address: "1-1 Example Town" },
  counterparty_representative: null,
  country: "JP",
  subjects: [{ type: "person", person_id: personId }],
  data_items: ["name", "address"],
  legal_basis: "consent",
  recording_method: "each",
  contract_reference: null,
  first_provided_on: "2027-04-10",
  last_provided_on: "2027-04-10",
  acquisition: null,
  opt_out_published: null,
  reason: "Delivery",
}
const notice = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  title: "Retained personal data",
  body: "Purposes of use and how to make a request.",
  published_on: "2027-04-01",
  reason: "First version",
}

export const privacyCases: ToolCase[] = [
  {
    tool: "list_privacy_requests",
    args: { person_id: personId, kind: "disclosure" },
    method: "GET",
    path: "/compliance/privacy-requests",
    query: { person_id: personId, kind: "disclosure" },
  },
  {
    tool: "save_privacy_request",
    args: { idempotency_key: key, record: request },
    method: "POST",
    path: "/compliance/privacy-requests",
    body: request,
    headers: { "idempotency-key": key },
  },
  {
    tool: "list_privacy_verifications",
    args: { request_id: requestId, limit: 10 },
    method: "GET",
    path: `/compliance/privacy-requests/${requestId}/verifications`,
    query: { limit: "10" },
  },
  {
    tool: "record_privacy_verification",
    args: { idempotency_key: key, record: verification },
    method: "POST",
    path: `/compliance/privacy-requests/${requestId}/verifications`,
    body: verification,
    headers: { "idempotency-key": key },
  },
  {
    tool: "list_privacy_actions",
    args: { request_id: requestId },
    method: "GET",
    path: `/compliance/privacy-requests/${requestId}/actions`,
  },
  {
    tool: "record_privacy_action",
    args: { idempotency_key: key, record: action },
    method: "POST",
    path: `/compliance/privacy-requests/${requestId}/actions`,
    body: action,
    headers: { "idempotency-key": key },
  },
  {
    tool: "export_personal_data",
    args: { idempotency_key: key, record: disclosure },
    method: "POST",
    path: `/compliance/privacy-requests/${requestId}/disclosures`,
    body: disclosure,
    headers: { "idempotency-key": key },
  },
  {
    tool: "hand_off_privacy_erasure",
    args: { idempotency_key: key, record: erasure },
    method: "POST",
    path: `/compliance/privacy-requests/${requestId}/erasures`,
    body: erasure,
    headers: { "idempotency-key": key },
  },
  {
    tool: "list_personal_data_provisions",
    args: { person_id: personId, direction: "provided", retention_ended_before: "2026-01-01" },
    method: "GET",
    path: "/compliance/privacy-provisions",
    query: { person_id: personId, direction: "provided", retention_ended_before: "2026-01-01" },
  },
  {
    tool: "save_personal_data_provision",
    args: { idempotency_key: key, record: provision },
    method: "POST",
    path: "/compliance/privacy-provisions",
    body: provision,
    headers: { "idempotency-key": key },
  },
  {
    tool: "list_privacy_notices",
    args: { search: "Retained" },
    method: "GET",
    path: "/compliance/privacy-notices",
    query: { search: "Retained" },
  },
  {
    tool: "save_privacy_notice",
    args: { idempotency_key: key, record: notice },
    method: "POST",
    path: "/compliance/privacy-notices",
    body: notice,
    headers: { "idempotency-key": key },
  },
]
