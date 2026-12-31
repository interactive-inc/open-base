import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const key = crypto.randomUUID()
const link = { type: "opportunity", id: crypto.randomUUID() }
const file = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Proposal",
  folder: "販売/提案",
  visibility: "all",
  attachment_id: crypto.randomUUID(),
  sha256: "a".repeat(64),
  file_name: "proposal.pdf",
  content_type: "application/pdf",
  byte_size: 1200,
  links: [link],
}
const replacement = { ...file, expected_revision: 1, links: [] }

export const fileCases: ToolCase[] = [
  {
    tool: "file_records",
    args: { search: "見積.pdf", limit: 20 },
    rejectedArgs: [{ search: " " }],
    method: "GET",
    path: "/knowledge/files",
    query: { search: "見積.pdf", limit: "20" },
  },
  {
    tool: "file_records",
    args: { link, search: "資料", folder: file.folder, content: "提案" },
    rejectedArgs: [{ folder: "../foo" }, { folder: "foo", content: " " }],
    method: "GET",
    path: "/knowledge/files",
    query: { link: `opportunity:${link.id}`, search: "資料", folder: file.folder, content: "提案" },
  },
  {
    tool: "file_records",
    args: { link, limit: 20 },
    rejectedArgs: [{ link: { type: "expense", id: link.id } }],
    method: "GET",
    path: "/knowledge/files",
    query: { link: `opportunity:${link.id}`, limit: "20" },
  },
  {
    tool: "file_records",
    args: { id: file.id, history: true },
    method: "GET",
    path: "/knowledge/files",
    query: { id: file.id, history: "true" },
  },
  {
    tool: "file_save",
    args: { idempotency_key: key, record: file },
    rejectedArgs: [{ idempotency_key: key, record: { ...file, links: [] } }],
    method: "POST",
    path: "/knowledge/files",
    body: file,
    headers: { "idempotency-key": key },
  },
  {
    tool: "file_save",
    args: { idempotency_key: key, record: { ...replacement, links: undefined } },
    method: "POST",
    path: "/knowledge/files",
    body: replacement,
    headers: { "idempotency-key": key },
  },
  {
    tool: "file_link",
    args: { id: file.id, link },
    rejectedArgs: [{ id: file.id, link: { ...link, type: "expense" } }],
    method: "PUT",
    path: `/knowledge/files/${file.id}/links/opportunity/${link.id}`,
  },
  {
    tool: "file_unlink",
    args: { id: file.id, link },
    method: "DELETE",
    path: `/knowledge/files/${file.id}/links/opportunity/${link.id}`,
  },
  {
    tool: "file_delete",
    args: { id: file.id, expected_revision: 2 },
    rejectedArgs: [{ id: file.id }],
    method: "DELETE",
    path: `/knowledge/files/${file.id}`,
    query: { expected_revision: "2" },
  },
]
