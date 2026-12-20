import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const interval = { starts_at: "2099-01-02T00:00:00.000Z", ends_at: "2099-01-02T09:00:00.000Z" }
export const developmentCases: ToolCase[] = []
for (const [name, path, details] of [
  [
    "development",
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
    "meeting",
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
    "survey",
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
    "survey_response",
    "/talent/responses",
    { action: "submit", survey_id: crypto.randomUUID(), survey_revision: 2, answers: ["Support"] },
  ],
] as const) {
  const record = { id: crypto.randomUUID(), expected_revision: 0, reason: "Record", ...details }
  const key = crypto.randomUUID()
  developmentCases.push(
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
  if (name === "development")
    developmentCases.push({
      tool: "development_delete",
      args: { id: record.id, expected_revision: 1 },
      method: "DELETE",
      path: `${path}/${record.id}`,
      query: { expected_revision: "1" },
    })
}
