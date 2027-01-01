import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const classId = crypto.randomUUID()
const shareholderId = crypto.randomUUID()
const organizationId = crypto.randomUUID()
const key = crypto.randomUUID()
const shareClass = {
  id: classId,
  expected_revision: 0,
  name: "Common",
  issued_shares: 1000,
  effective_on: "2027-04-01",
  reason: "Incorporation",
}
const shareholder = {
  id: shareholderId,
  expected_revision: 0,
  kind: "corporation",
  name: "Example Holdings",
  address: "1-1 Example, Example City",
  effective_on: "2027-04-01",
  reason: "Incorporation",
}
const link = {
  shareholder_id: shareholderId,
  expected_revision: 0,
  subject: { type: "organization", organization_id: organizationId },
  evidence: "corporate_number",
  evidence_note: "Checked the corporate number on the certificate",
  reason: "Same company",
}
const movement = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  kind: "issuance",
  effective_on: "2027-04-01",
  lines: [
    {
      shareholder_id: shareholderId,
      class_id: classId,
      shares: 1000,
      acquired_on: "2027-04-01",
      certificate_numbers: [],
    },
  ],
  evidence: [{ type: "document", description: "Articles of incorporation" }],
  decision: null,
  note: null,
}
const inspection = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  requester: { type: "creditor", name: "Example Lender" },
  kinds: ["inspection"],
  stated_reason: "To confirm the shareholders before a loan",
  received_on: "2027-05-01",
  status: "received",
  responded_on: null,
  refusal_reason: null,
  note: null,
}

export const shareholderCases: ToolCase[] = [
  {
    tool: "list_share_classes",
    args: { id: classId, history: true },
    method: "GET",
    path: "/governance/shareholder-classes",
    query: { id: classId, history: "true" },
  },
  {
    tool: "save_share_class",
    args: { idempotency_key: key, record: shareClass },
    method: "POST",
    path: "/governance/shareholder-classes",
    body: shareClass,
    headers: { "idempotency-key": key },
  },
  {
    tool: "list_shareholders",
    args: { limit: 10 },
    method: "GET",
    path: "/governance/shareholders",
    query: { limit: "10" },
  },
  {
    tool: "get_shareholder",
    args: { shareholder_id: shareholderId },
    method: "GET",
    path: `/governance/shareholders/${shareholderId}`,
  },
  {
    tool: "save_shareholder",
    args: { idempotency_key: key, record: shareholder },
    method: "POST",
    path: "/governance/shareholders",
    body: shareholder,
    headers: { "idempotency-key": key },
  },
  {
    tool: "link_shareholder",
    args: { idempotency_key: key, record: link },
    method: "POST",
    path: `/governance/shareholders/${shareholderId}/links`,
    body: link,
    headers: { "idempotency-key": key },
  },
  {
    tool: "list_share_movements",
    args: { shareholder_id: shareholderId },
    method: "GET",
    path: "/governance/shareholder-movements",
    query: { shareholder_id: shareholderId },
  },
  {
    tool: "record_share_movement",
    args: { idempotency_key: key, record: movement },
    method: "POST",
    path: "/governance/shareholder-movements",
    body: movement,
    headers: { "idempotency-key": key },
  },
  {
    tool: "get_shareholder_register",
    args: { as_of: "2027-04-30" },
    method: "GET",
    path: "/governance/shareholder-register",
    query: { as_of: "2027-04-30" },
  },
  {
    tool: "list_shareholder_register_inspections",
    args: { status: "received" },
    method: "GET",
    path: "/governance/shareholder-inspections",
    query: { status: "received" },
  },
  {
    tool: "save_shareholder_register_inspection",
    args: { idempotency_key: key, record: inspection },
    method: "POST",
    path: "/governance/shareholder-inspections",
    body: inspection,
    headers: { "idempotency-key": key },
  },
]
