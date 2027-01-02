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
  selectors: ["EMP/1:社員"],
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
    tool: "list_job_applications",
    args: { handover: "true", id: application.id },
    method: "GET",
    path: "/talent/recruitments/applications",
    query: { handover: "true", id: application.id },
  },
  {
    tool: "list_job_applications",
    args: { disclosure_candidate_id: application.candidate_id, limit: 25 },
    method: "GET",
    path: "/talent/recruitments/applications",
    query: { disclosure_candidate_id: application.candidate_id, limit: "25" },
  },
  {
    tool: "list_candidate_erasure_deadlines",
    args: { due_by: "2026-12-31" },
    method: "GET",
    path: "/talent/recruitments/erasures",
    query: { due_by: "2026-12-31" },
  },
]
for (const [listTool, saveTool, path, record] of [
  ["list_job_postings", "save_job_posting", "/talent/recruitments/postings", posting],
  [
    "list_job_applications",
    "save_job_application",
    "/talent/recruitments/applications",
    application,
  ],
] as const) {
  const key = crypto.randomUUID()
  recruitmentCases.push(
    {
      tool: listTool,
      args: { id: record.id },
      method: "GET",
      path,
      query: { id: record.id },
    },
    {
      tool: saveTool,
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
  tool: "erase_candidate",
  args: { idempotency_key: key, record: erasure },
  method: "POST",
  path: "/talent/recruitments/erasures",
  body: erasure,
  headers: { "idempotency-key": key },
})
