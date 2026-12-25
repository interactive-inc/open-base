import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { campaignInputSchema } from "@/api/http/marketing/campaign-input"
import { apiRequest } from "@/mcp/lib/api-request"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"

const root = "/marketing/campaigns"

/** キャンペーン。電話、メール、催しなどの声掛けの企画。相手へ連絡することはしない。 */
export function registerCampaignTools(server: McpServer) {
  server.tool(
    "campaign_records",
    "List campaigns: planned or running efforts to approach many leads or people by call, email, post (including fax), event or web. parent_id returns the campaigns placed directly under that one. starts_from and starts_until skip campaigns without a start day. search matches a part of the name.",
    {
      id: z.uuid().lowercase().optional(),
      search: z.string().trim().min(1).max(200).optional(),
      status: z.enum(["planned", "active", "finished", "cancelled"]).optional(),
      channel: z.enum(["call", "email", "post", "event", "web", "other"]).optional(),
      owner_employee_id: z.string().trim().min(1).optional(),
      parent_id: z.uuid().lowercase().optional(),
      starts_from: z.iso.date().optional(),
      starts_until: z.iso.date().optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).max(100000).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(root, { query })),
  )
  server.tool(
    "campaign_save",
    "Record or correct a campaign only with explicit user intent. It does not contact anyone. Expected revision 0 records it. Send every field and null for what is unknown. Any status can change to any other. Set parent_id to group campaigns, for example monthly ones under a yearly one; a campaign cannot be placed under itself or under one of its descendants. The owner must be an active employee when you set or change it. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: campaignInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(root, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
  server.tool(
    "campaign_delete",
    "Delete a campaign with all its versions. One that has campaigns under it is refused: move them first. To keep one that did not take place, save it as cancelled instead. Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404.",
    { id: z.uuid().lowercase(), expected_revision: z.number().int().positive().max(2147483647) },
    toolAnnotations.destructive,
    async ({ id, expected_revision }) =>
      jsonResult(
        await apiRequest(`${root}/${segment(id)}`, {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
}
