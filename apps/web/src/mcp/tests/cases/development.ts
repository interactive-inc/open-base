import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const interval = { starts_at: "2099-01-02T00:00:00.000Z", ends_at: "2099-01-02T09:00:00.000Z" }
export const developmentCases: ToolCase[] = []
for (const [listTool, saveTool, deleteTool, path, details] of [
  [
    "list_skill_development_records",
    "save_skill_development_record",
    "delete_skill_development_record",
    "/talent/development",
    {
      action: "record",
      kind: "skill",
      name: "Writing",
      level: 3,
      on: "2025-01-01",
      expires_on: null,
      evidence: null,
    },
  ],
  [
    "list_one_on_one_meetings",
    "save_one_on_one_meeting",
    "delete_one_on_one_meeting",
    "/talent/meetings",
    {
      action: "schedule",
      partner_id: crypto.randomUUID(),
      name: "Review",
      ...interval,
      notes: null,
      follow_up: null,
    },
  ],
  [
    "list_surveys",
    "save_survey",
    "delete_survey",
    "/talent/surveys",
    {
      action: "draft",
      name: "Feedback",
      questions: ["What helped?"],
      participants: [crypto.randomUUID()],
      deadline: interval.ends_at,
    },
  ],
  [
    "list_survey_responses",
    "save_survey_response",
    "delete_survey_response",
    "/talent/responses",
    { action: "submit", survey_id: crypto.randomUUID(), survey_revision: 2, answers: ["Support"] },
  ],
] as const) {
  const record = { id: crypto.randomUUID(), expected_revision: 0, reason: "Record", ...details }
  const key = crypto.randomUUID()
  developmentCases.push(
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
  developmentCases.push({
    tool: deleteTool,
    args: { id: record.id, expected_revision: 1 },
    method: "DELETE",
    path: `${path}/${record.id}`,
    query: { expected_revision: "1" },
  })
}
