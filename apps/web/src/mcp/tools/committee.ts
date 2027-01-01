import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { apiRequest } from "@/mcp/lib/api-request"
import { committeeInputSchema } from "@/api/http/safety/committee-input"
import { committeeMeetingInputSchema } from "@/api/http/safety/committee-meeting-input"

/** 安全委員会と衛生委員会の構成、開催、議事の記録。構成が法令を満たすかを判定しない。 */
export function registerCommitteeTools(server: McpServer) {
  server.tool(
    "list_safety_committees",
    "List safety and health committees with their members. This tool does not judge whether the composition meets the law. Set history with an ID to read every version.",
    {
      id: z.uuid().lowercase().optional(),
      search: z.string().trim().min(1).max(200).optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/safety/committees", { query })),
  )
  server.tool(
    "save_safety_committee",
    "Register, amend or dissolve a safety and health committee only with explicit user intent. Every member must be an active employee. Expected revision 0 registers it with a null reason; later versions need a reason. Dissolving is final. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: committeeInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/safety/committees", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "list_safety_committee_meetings",
    "List committee meetings with the opinions, measures and the last date each record must be kept. Filter by committee_id. Set history with an ID to read every version.",
    {
      id: z.uuid().lowercase().optional(),
      committee_id: z.uuid().lowercase().optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/safety/committees/meetings", { query })),
  )
  server.tool(
    "save_safety_committee_meeting",
    "Record a committee meeting that was held, only with explicit user intent. Attendees must be members of the committee. Never write health information about an individual. recorded_on is the company date of today. Expected revision 0 records it with a null reason; later versions need a reason. Set status to voided to withdraw a mistaken record; versions are never deleted. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: committeeMeetingInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/safety/committees/meetings", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
}
