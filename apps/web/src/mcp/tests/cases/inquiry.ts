import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const inquiryId = crypto.randomUUID()
const personId = crypto.randomUUID()
const employeeId = crypto.randomUUID()
const leadId = crypto.randomUUID()
const opportunityId = crypto.randomUUID()
const key = crypto.randomUUID()
const inquiry = {
  id: inquiryId,
  expected_revision: 0,
  subject: "Question about an order",
  body: "The delivery has not arrived yet.",
  channel: "email",
  received_at: "2027-04-10T00:00:00.000Z",
  requester: {
    type: "unknown",
    name: "Alex Example",
    organization_name: "Example Trading",
    title: null,
    email: "you@example.com",
    phone: null,
    address: null,
    corporate_number: null,
  },
  customer_type: null,
  assignee_id: null,
  lead_id: leadId,
  opportunity_id: null,
  status: "new",
  reason: "Received",
}
const entry = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  inquiry_id: inquiryId,
  kind: "response",
  channel: "email",
  corrects_id: null,
  body: "We are checking the shipment.",
}
const link = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  inquiry_id: inquiryId,
  target: { type: "person", person_id: personId },
  basis: "human_confirmed",
  evidence: "reply",
  status: "proposed",
  reason: "Same signature",
}
const harassment = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  inquiry_id: inquiryId,
  raised_on: "2027-04-10",
  raised_by_employee_id: employeeId,
  action: "flagged",
  escalated_to: null,
  reason: "Repeated abusive calls",
}
const erasure = { inquiry_id: inquiryId, basis: "retention_expired" }

export const inquiryCases: ToolCase[] = [
  {
    tool: "support_inquiry_assignees",
    args: { limit: 20 },
    method: "GET",
    path: "/support/inquiries/assignees",
    query: { limit: "20" },
  },
  {
    tool: "support_inquiry_records",
    args: { person_id: personId, lead_id: leadId, opportunity_id: opportunityId, status: "new" },
    method: "GET",
    path: "/support/inquiries",
    query: { person_id: personId, lead_id: leadId, opportunity_id: opportunityId, status: "new" },
  },
  {
    tool: "support_inquiry_save",
    args: { idempotency_key: key, record: inquiry },
    method: "POST",
    path: "/support/inquiries",
    body: inquiry,
    headers: { "idempotency-key": key },
  },
  {
    tool: "support_inquiry_entries",
    args: { inquiry_id: inquiryId, limit: 10 },
    method: "GET",
    path: `/support/inquiries/${inquiryId}/entries`,
    query: { limit: "10" },
  },
  {
    tool: "support_inquiry_entry_append",
    args: { idempotency_key: key, record: entry },
    method: "POST",
    path: `/support/inquiries/${inquiryId}/entries`,
    body: entry,
    headers: { "idempotency-key": key },
  },
  {
    tool: "support_inquiry_links",
    args: { inquiry_id: inquiryId },
    method: "GET",
    path: `/support/inquiries/${inquiryId}/links`,
  },
  {
    tool: "support_inquiry_link_save",
    args: { idempotency_key: key, record: link },
    method: "POST",
    path: `/support/inquiries/${inquiryId}/links`,
    body: link,
    headers: { "idempotency-key": key },
  },
  {
    tool: "support_inquiry_harassment",
    args: { inquiry_id: inquiryId },
    method: "GET",
    path: `/support/inquiries/${inquiryId}/harassment`,
  },
  {
    tool: "support_inquiry_harassment_save",
    args: { idempotency_key: key, record: harassment },
    method: "POST",
    path: `/support/inquiries/${inquiryId}/harassment`,
    body: harassment,
    headers: { "idempotency-key": key },
  },
  {
    tool: "support_inquiry_disclosure",
    args: { person_id: personId },
    method: "GET",
    path: "/support/inquiries/disclosure",
    query: { person_id: personId },
  },
  {
    tool: "support_inquiry_erase",
    args: { idempotency_key: key, record: erasure },
    method: "POST",
    path: `/support/inquiries/${inquiryId}/erasure`,
    body: erasure,
    headers: { "idempotency-key": key },
  },
]
