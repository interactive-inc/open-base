import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const id = crypto.randomUUID()
const announcement = {
  id,
  expected_revision: 0,
  title: "Office closure",
  body: "The office is closed on the last Friday.",
  audience: { type: "all" },
  ends_on: "2027-04-30",
  requires_acknowledgment: true,
  change: { type: "drafted" },
  reason: "Draft",
}
const key = crypto.randomUUID()

export const announcementCases: ToolCase[] = [
  {
    tool: "announcement_records",
    args: { pending: true, limit: 10 },
    method: "GET",
    path: "/knowledge/announcements",
    query: { pending: "true", limit: "10" },
  },
  {
    tool: "announcement_save",
    args: { idempotency_key: key, record: announcement },
    method: "POST",
    path: "/knowledge/announcements",
    body: announcement,
    headers: { "idempotency-key": key },
  },
  {
    tool: "announcement_acknowledgments",
    args: { id },
    method: "GET",
    path: `/knowledge/announcements/${id}/acknowledgments`,
  },
  {
    tool: "announcement_acknowledge",
    args: { idempotency_key: key, id, record: { revision: 2 } },
    method: "POST",
    path: `/knowledge/announcements/${id}/acknowledgments`,
    body: { revision: 2 },
    headers: { "idempotency-key": key },
  },
  {
    tool: "announcement_remind",
    args: { idempotency_key: key, id, record: { revision: 2, reason: "Due this week" } },
    method: "POST",
    path: `/knowledge/announcements/${id}/reminders`,
    body: { revision: 2, reason: "Due this week" },
    headers: { "idempotency-key": key },
  },
  {
    tool: "announcement_delete",
    args: { id, expected_revision: 3 },
    method: "DELETE",
    path: `/knowledge/announcements/${id}`,
    query: { expected_revision: "3" },
  },
]
