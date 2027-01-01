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
    tool: "list_peer_recognitions",
    args: { id: record.id },
    method: "GET",
    path,
    query: { id: record.id },
  },
  {
    tool: "save_peer_recognition",
    args: { idempotency_key: key, record },
    method: "POST",
    path,
    body: record,
    headers: { "idempotency-key": key },
  },
  {
    tool: "delete_peer_recognition",
    args: { id: record.id, expected_revision: 1 },
    method: "DELETE",
    path: `${path}/${record.id}`,
    query: { expected_revision: "1" },
  },
]
