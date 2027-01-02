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
    tool: "list_announcements",
    args: { pending: true, limit: 10 },
    method: "GET",
    path: "/knowledge/announcements",
    query: { pending: "true", limit: "10" },
  },
  {
    tool: "save_announcement",
    args: { idempotency_key: key, record: announcement },
    method: "POST",
    path: "/knowledge/announcements",
    body: announcement,
    headers: { "idempotency-key": key },
  },
  {
    tool: "list_announcement_acknowledgments",
    args: { id, include_newcomers: true },
    query: { include_newcomers: "true" },
    method: "GET",
    path: `/knowledge/announcements/${id}/acknowledgments`,
  },
  {
    tool: "acknowledge_announcement",
    args: { idempotency_key: key, id, record: { revision: 2 } },
    method: "POST",
    path: `/knowledge/announcements/${id}/acknowledgments`,
    body: { revision: 2 },
    headers: { "idempotency-key": key },
  },
  {
    tool: "remind_announcement_recipients",
    args: { idempotency_key: key, id, record: { revision: 2, reason: "Due this week" } },
    method: "POST",
    path: `/knowledge/announcements/${id}/reminders`,
    body: { revision: 2, reason: "Due this week" },
    headers: { "idempotency-key": key },
  },
  {
    tool: "delete_announcement",
    args: { id, expected_revision: 3 },
    method: "DELETE",
    path: `/knowledge/announcements/${id}`,
    query: { expected_revision: "3" },
  },
]
