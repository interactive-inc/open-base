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
const path = "/talent/recognition"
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
  {
    tool: "recognition_delete",
    args: { id: record.id, expected_revision: 1 },
    method: "DELETE",
    path: `${path}/${record.id}`,
    query: { expected_revision: "1" },
  },
]
