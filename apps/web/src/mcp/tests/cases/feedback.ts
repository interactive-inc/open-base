import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const root = "/support/feedback"
const key = crypto.randomUUID()
const id = crypto.randomUUID()
const label = { id: crypto.randomUUID(), expected_revision: 0, name: "Search" }
const report = {
  id,
  type: "bug",
  title: "Export stops",
  body: "It stops half way.",
  label_ids: [label.id],
}
const reply = { id: crypto.randomUUID(), body: "It still stops." }
const headers = { "idempotency-key": key }

export const feedbackCases: ToolCase[] = [
  {
    tool: "feedback_records",
    args: { type: "bug", status: "open", label_id: label.id, search: "export", limit: 20 },
    rejectedArgs: [{ status: "done" }],
    method: "GET",
    path: root,
    query: { type: "bug", status: "open", label_id: label.id, search: "export", limit: "20" },
  },
  {
    tool: "feedback_report",
    args: { idempotency_key: key, record: report },
    rejectedArgs: [{ idempotency_key: key, record: { ...report, title: "two\nlines" } }],
    method: "POST",
    path: root,
    body: report,
    headers,
  },
  {
    tool: "feedback_change",
    args: { idempotency_key: key, id, change: { expected_revision: 1, status: "closed" } },
    rejectedArgs: [{ idempotency_key: key, id, change: { expected_revision: 1 } }],
    method: "POST",
    path: `${root}/${id}/changes`,
    body: { expected_revision: 1, status: "closed" },
    headers,
  },
  {
    tool: "feedback_delete",
    args: { id, expected_revision: 2 },
    rejectedArgs: [{ id }],
    method: "DELETE",
    path: `${root}/${id}`,
    query: { expected_revision: "2" },
  },
  {
    tool: "feedback_replies",
    args: { feedback_id: id, offset: 50 },
    method: "GET",
    path: `${root}/${id}/replies`,
    query: { offset: "50" },
  },
  {
    tool: "feedback_reply",
    args: { idempotency_key: key, feedback_id: id, reply },
    rejectedArgs: [{ idempotency_key: key, feedback_id: id, reply: { ...reply, body: " " } }],
    method: "POST",
    path: `${root}/${id}/replies`,
    body: reply,
    headers,
  },
  {
    tool: "feedback_labels",
    args: { limit: 100 },
    method: "GET",
    path: `${root}/labels`,
    query: { limit: "100" },
  },
  {
    tool: "feedback_label_save",
    args: { idempotency_key: key, record: label },
    rejectedArgs: [{ idempotency_key: key, record: { ...label, name: "" } }],
    method: "POST",
    path: `${root}/labels`,
    body: label,
    headers,
  },
  {
    tool: "feedback_label_delete",
    args: { id: label.id, expected_revision: 1 },
    rejectedArgs: [{ id: label.id }],
    method: "DELETE",
    path: `${root}/labels/${label.id}`,
    query: { expected_revision: "1" },
  },
]
