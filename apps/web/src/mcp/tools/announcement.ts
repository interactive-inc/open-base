import { announcementInputSchema } from "@/api/http/knowledge/announcement-input"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"
import { acknowledgmentCommandSchema } from "@/api/http/knowledge/announcement-acknowledgment-input"
import { reminderCommandSchema } from "@/api/http/knowledge/announcement-reminder-input"

const path = (id: string, resource: "acknowledgments" | "reminders") =>
  `/knowledge/announcements/${segment(id)}/${resource}`

/** 社内告知。対象者は掲載した日の在籍と所属で決まり、このツールは対象者を書き換えない。 */
export function registerAnnouncementTools(server: McpServer) {
  server.tool(
    "list_announcements",
    "List company announcements. Without manage permission only the latest version of announcements you are addressed in and that are on display today are returned, without the audience or recipients. Set pending to list only those still waiting for your acknowledgment. Managers see every announcement with the recipient count and can set history with an ID to read every version.",
    {
      id: z.uuid().lowercase().optional(),
      search: z.string().trim().min(1).max(200).optional(),
      history: z.boolean().optional(),
      pending: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/knowledge/announcements", { query })),
  )
  server.tool(
    "save_announcement",
    "Use position_titles within an organization_units audience to limit recipients to matching primary position titles in those units. If acknowledgment is required, optionally set reminder_policy.max_count (zero disables reminders), min_interval_minutes, or both, fixed at publication for each content revision. Draft, revise, publish, amend or withdraw a company announcement only with explicit user intent. Publishing starts the display today, fixes the recipients from today's active employees and primary organization units, and notifies them. After publishing only the title, body and end date can be amended; changing the title or body asks recipients to acknowledge again and notifies those who already did. Withdrawing is final; to remove an announcement entirely use delete_announcement. The reason is optional. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: announcementInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/knowledge/announcements", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "list_announcement_acknowledgments",
    "Show, for managers, which recipients acknowledged the latest content version of an announcement, which versions each person acknowledged, and the reminders already sent. Find the ID with list_announcements. With employee read access, include_newcomers returns current matches outside the original audience. Check for prior follow-ups before using save_announcement to draft a separate notice for those employee IDs. For a regulation, separately record the actual notice via record_regulation_event. Each recipient uses acknowledge_regulation after reading the applicable version.",
    { id: z.uuid().lowercase(), include_newcomers: z.boolean().optional() },
    toolAnnotations.readOnly,
    async ({ id, ...query }) =>
      jsonResult(await apiRequest(path(id, "acknowledgments"), { query })),
  )
  server.tool(
    "acknowledge_announcement",
    "Record that you read the given content version of an announcement you are addressed in, only with explicit user intent that you have read it. Only the latest content version of an announcement on display can be acknowledged. Retry with the same body and key.",
    {
      idempotency_key: z.uuid().lowercase(),
      id: z.uuid().lowercase(),
      record: acknowledgmentCommandSchema,
    },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, id, record }) =>
      jsonResult(
        await apiRequest(path(id, "acknowledgments"), {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "remind_announcement_recipients",
    "Notify recipients who have not acknowledged the latest content version of an announcement on display, only with explicit user intent. A published reminder policy limits repeat sends across all managers for the same content version. Give the content version and, optionally, the reason. Retry with the same body and key; a retry never sends twice.",
    {
      idempotency_key: z.uuid().lowercase(),
      id: z.uuid().lowercase(),
      record: reminderCommandSchema,
    },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, id, record }) =>
      jsonResult(
        await apiRequest(path(id, "reminders"), {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "delete_announcement",
    "Delete a company announcement with all its versions, its acknowledgments and its reminder records, only with explicit user intent. Drafts, announcements on display and withdrawn ones can be deleted. Notifications already delivered stay with their recipients. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404.",
    { id: z.uuid().lowercase(), expected_revision: z.number().int().positive().max(2147483647) },
    toolAnnotations.destructive,
    async ({ id, expected_revision }) =>
      jsonResult(
        await apiRequest(`/knowledge/announcements/${segment(id)}`, {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
}
