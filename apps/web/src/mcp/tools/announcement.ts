import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { jsonResult, readOnly, segment, write } from "@/mcp/lib/api-tool"
import { apiRequest } from "@/mcp/lib/api-client"
import {
  acknowledgmentCommandSchema,
  announcementCommandSchema,
  reminderCommandSchema,
} from "@open-base/core/knowledge/announcement/domain/announcement-command"

const path = (id: string, resource: "acknowledgments" | "reminders") =>
  `/knowledge/announcements/${segment(id)}/${resource}`

/** 社内告知。対象者は掲載した日の在籍と所属で決まり、このツールは対象者を書き換えない。 */
export function registerAnnouncementTools(server: McpServer) {
  server.tool(
    "announcement_records",
    "List company announcements. Without manage permission only the latest version of announcements you are addressed in and that are on display today are returned, without the audience or recipients. Set pending to list only those still waiting for your acknowledgment. Managers see every announcement with the recipient count and can set history with an ID to read every version.",
    {
      id: z.uuid().optional(),
      search: z.string().trim().min(1).max(200).optional(),
      history: z.boolean().optional(),
      pending: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    readOnly,
    async (query) => jsonResult(await apiRequest("/knowledge/announcements", { query })),
  )
  server.tool(
    "announcement_save",
    "Draft, revise, publish, amend or withdraw a company announcement only with explicit user intent. Publishing starts the display today, fixes the recipients from today's active employees and primary organization units, and notifies them. After publishing only the title, body and end date can be amended; changing the title or body asks recipients to acknowledge again and notifies those who already did. Withdrawing is final. Retry with the same body and key.",
    { idempotency_key: z.uuid(), record: announcementCommandSchema },
    { ...write, idempotentHint: true },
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
    "announcement_acknowledgments",
    "Show, for managers, which recipients acknowledged the latest content version of an announcement, which versions each person acknowledged, and the reminders already sent.",
    { id: z.uuid() },
    readOnly,
    async ({ id }) => jsonResult(await apiRequest(path(id, "acknowledgments"))),
  )
  server.tool(
    "announcement_acknowledge",
    "Record that you read the given content version of an announcement you are addressed in, only with explicit user intent that you have read it. Only the latest content version of an announcement on display can be acknowledged. Retry with the same body and key.",
    { idempotency_key: z.uuid(), id: z.uuid(), record: acknowledgmentCommandSchema },
    { ...write, idempotentHint: true },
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
    "announcement_remind",
    "Notify recipients who have not acknowledged the latest content version of an announcement on display, only with explicit user intent. Give the content version and the reason. Retry with the same body and key; a retry never sends twice.",
    { idempotency_key: z.uuid(), id: z.uuid(), record: reminderCommandSchema },
    { ...write, idempotentHint: true },
    async ({ idempotency_key, id, record }) =>
      jsonResult(
        await apiRequest(path(id, "reminders"), {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
}
