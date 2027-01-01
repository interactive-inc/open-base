import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const conditions = {
  employer: "Example Company",
  duties: "Customer support",
  duties_scope: "Duties set by the company",
  work_place: "Head office",
  work_place_scope: "Offices set by the company",
  contract: { type: "indefinite" },
  part_time: false,
  dispatch: false,
  trial_period: null,
  hours: "9:00 to 18:00",
  holidays: "Saturdays and Sundays",
  wages: "Monthly salary",
  insurance: "Social insurance",
  smoking: "No smoking indoors",
  non_regular: null,
}
const posting = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Support specialist",
  conditions,
  stages: ["Documents"],
  selectors: [crypto.randomUUID()],
  retention_days: 180,
  status: "open",
  change: { type: "opened" },
  reason: "Open",
}
const application = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  posting_id: posting.id,
  posting_revision: 1,
  candidate_id: crypto.randomUUID(),
  candidate: { name: "Example Candidate", email: "candidate@example.com", phone: null, note: null },
  applied_on: "2026-06-01",
  stage: "Documents",
  status: "screening",
  evaluations: [],
  offer: null,
  response: null,
  closed_on: null,
  handover: null,
  change: { type: "applied" },
  reason: "Received",
}
const erasure = { candidate_id: application.candidate_id, basis: "retention_expired" }

export const recruitmentCases: ToolCase[] = [
  {
    tool: "recruitment_application_records",
    args: { disclosure_candidate_id: application.candidate_id, limit: 25 },
    method: "GET",
    path: "/talent/recruitments/applications",
    query: { disclosure_candidate_id: application.candidate_id, limit: "25" },
  },
  {
    tool: "recruitment_erasure_records",
    args: { due_by: "2026-12-31" },
    method: "GET",
    path: "/talent/recruitments/erasures",
    query: { due_by: "2026-12-31" },
  },
]
for (const [name, path, record] of [
  ["recruitment_posting", "/talent/recruitments/postings", posting],
  ["recruitment_application", "/talent/recruitments/applications", application],
] as const) {
  const key = crypto.randomUUID()
  recruitmentCases.push(
    {
      tool: name + "_records",
      args: { id: record.id },
      method: "GET",
      path,
      query: { id: record.id },
    },
    {
      tool: name + "_save",
      args: { idempotency_key: key, record },
      method: "POST",
      path,
      body: record,
      headers: { "idempotency-key": key },
    },
  )
}
const key = crypto.randomUUID()
recruitmentCases.push({
  tool: "recruitment_erasure_execute",
  args: { idempotency_key: key, record: erasure },
  method: "POST",
  path: "/talent/recruitments/erasures",
  body: erasure,
  headers: { "idempotency-key": key },
})
