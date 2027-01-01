import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const record = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  action: "draft",
  reason: "New",
  content: {
    kind: "minutes",
    name: "Meeting",
    body: "Notes",
    origin: "statement",
    attribution: "Team",
    subject: "Support",
    effective_from: "2025-01-01",
    effective_until: null,
    readers: [],
    sources: [],
  },
}
const key = crypto.randomUUID()
const path = "/knowledge/documents"
const query = {
  verification: "verified",
  source_id: record.id,
  subject: "Support",
  as_of: "2025-03-01",
}
export const documentCases: ToolCase[] = [
  { tool: "list_company_documents", args: query, method: "GET", path, query },
  {
    tool: "save_company_document",
    args: { idempotency_key: key, record },
    method: "POST",
    path,
    body: record,
    headers: { "idempotency-key": key },
  },
  {
    tool: "delete_company_document",
    args: { id: record.id, expected_revision: 2 },
    method: "DELETE",
    path: `${path}/${record.id}`,
    query: { expected_revision: "2" },
  },
]
