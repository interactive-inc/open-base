import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const record = {
  id: crypto.randomUUID(),
  recipient_id: crypto.randomUUID(),
  expected_revision: 0,
  status: "given",
  message: "Thanks",
  points: 10,
  reason: "Support",
}
const key = crypto.randomUUID()
const path = "/people/recognition"
export const recognitionCases: ToolCase[] = [
  {
    tool: "recognition_records",
    args: { id: record.id },
    method: "GET",
    path,
    query: { id: record.id },
  },
  {
    tool: "recognition_save",
    args: { idempotency_key: key, record },
    method: "POST",
    path,
    body: record,
    headers: { "idempotency-key": key },
  },
]
