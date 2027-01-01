import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { activityInputSchema } from "@/api/http/commerce/activity-input"
import { activityReferenceSchema } from "@/api/http/commerce/activity-reference.schema"
import { apiRequest } from "@/mcp/lib/api-request"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"

/** 電話、メール、面談、訪問、作業の予定と記録。相手へ電話やメールを送ることはしない。 */
export function registerActivityTools(server: McpServer) {
  server.tool(
    "list_sales_activities",
    "List activities (calls, emails, meetings, visits and tasks), planned or done, with the people, organizations, leads, opportunities, contracts, campaigns and participating employees they refer to. Names of the referred records are not returned. Pass references to list activities that refer to any of them. status planned returns the earliest day first; otherwise the latest day comes first. search needs an id, references, an owner or a period of up to a year. Lists return the first 500 characters of the notes; read one activity by id for the full notes before you change it.",
    {
      id: z.uuid().lowercase().optional(),
      references: z.array(activityReferenceSchema).min(1).optional(),
      owner_employee_id: z
        .string()
        .regex(/^\S{1,128}$/)
        .optional(),
      status: z.enum(["planned", "done", "cancelled"]).optional(),
      channel: z.enum(["call", "email", "meeting", "visit", "task", "other"]).optional(),
      outcome: z
        .enum(["connected", "absent", "unanswered", "refused"])
        .optional()
        .describe("Result of a finished call"),
      from: z.iso.date().optional(),
      to: z.iso.date().optional(),
      search: z.string().trim().min(1).optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async ({ references, ...query }) => {
      const search = new URLSearchParams(
        references?.map((reference) => ["reference", `${reference.type}:${reference.id}`]),
      )
      return jsonResult(await apiRequest(`/commerce/activities?${search.toString()}`, { query }))
    },
  )
  server.tool(
    "save_sales_activity",
    "Plan or record an activity, or change one, only with explicit user intent. It does not call, email or invite anyone. Expected revision 0 creates it. A change replaces every field and the previous content is not kept, so read the activity by id first and send all fields back with your change; after a 409 read again. references lists the counterpart first and needs at least one person, organization, lead, opportunity, contract or campaign; add employees who took part as type employee. For a call to a member of a campaign, refer to both the lead or person and the campaign. activity_on is the planned or actual day; when starts_at is given the day is taken from it in the company time zone. A done activity cannot be after today. outcome is only for a done call: connected, absent (the person was away), unanswered or refused. The outcome does not keep anyone off later campaigns: when they ask not to be called again, also record call_refusal on the lead or the phone contact. The owner must be an active employee when you set or change it. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: activityInputSchema },
    { ...toolAnnotations.destructive, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/commerce/activities", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "summarize_sales_activities",
    "Summarize the activities of up to 100 people, organizations, leads, opportunities, contracts, campaigns or employees: for each, the last day something was done (last_on), the earliest day still planned, overdue ones included (next_on), and the number of activities by channel, status and call outcome. Calls that did not reach anyone have the outcome absent or unanswered. Pass from to look only at activities on or after that day. A record without activities, or one that does not exist, returns null days and no counts.",
    {
      references: z.array(activityReferenceSchema).min(1).max(100),
      from: z.iso.date().optional(),
    },
    toolAnnotations.readOnly,
    async ({ references, ...query }) => {
      const search = new URLSearchParams(
        references.map((reference) => ["reference", `${reference.type}:${reference.id}`]),
      )
      return jsonResult(
        await apiRequest(`/commerce/activities/summaries?${search.toString()}`, { query }),
      )
    },
  )
  server.tool(
    "count_sales_activities",
    "Count activities in a period by owner, channel, status and call outcome, for example to compare how many calls each employee made and how many connected. from and to are inclusive days; leave them out to count every activity. Owners are employee IDs, or null for activities nobody is in charge of.",
    {
      from: z.iso.date().optional(),
      to: z.iso.date().optional(),
      owner_employee_id: z
        .string()
        .regex(/^\S{1,128}$/)
        .optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/commerce/activities/counts", { query })),
  )
  server.tool(
    "delete_sales_activity",
    "Delete an activity recorded by mistake. To keep one that did not take place, save it as cancelled instead. One that has a file on it is refused: unlink or delete the file first. Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404.",
    {
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().positive().max(2147483647),
    },
    toolAnnotations.destructive,
    async ({ id, expected_revision }) =>
      jsonResult(
        await apiRequest(`/commerce/activities/${segment(id)}`, {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
}
