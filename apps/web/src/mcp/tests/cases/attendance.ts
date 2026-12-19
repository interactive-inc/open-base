import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const interval = { starts_at: "2099-01-02T00:00:00.000Z", ends_at: "2099-01-02T09:00:00.000Z" }
export const attendanceCases: ToolCase[] = []
for (const [name, path, details] of [
  ["shift", "/attendance/shifts", { action: "clock_in" }],
  ["schedule", "/attendance/schedules", { action: "plan", ...interval }],
  ["leave", "/attendance/leave", { action: "notify", category: "annual", ...interval }],
] as const) {
  const record = { id: crypto.randomUUID(), expected_revision: 0, reason: "Record", ...details }
  const key = crypto.randomUUID()
  attendanceCases.push(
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
