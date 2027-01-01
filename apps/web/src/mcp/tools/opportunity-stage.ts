import { opportunityConditions } from "@/api/http/commerce/opportunity-conditions"
import { opportunityReport } from "@/api/http/commerce/opportunity-report"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"
import { opportunityStageInputSchema } from "@/api/http/commerce/opportunity-stage-input"

/** 会社が決める商談の段階。商談は `catalogs.ts` の `opportunity` で扱う。 */
export function registerOpportunityStageTools(server: McpServer) {
  server.tool(
    "aggregate_opportunities",
    "Count active opportunities and total priced yen by stage, owner, department or close month. Up to 366 calendar days and 100 groups.",
    opportunityConditions.shape,
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/commerce/opportunities/aggregate", { query })),
  )
  server.tool(
    "list_opportunity_reports",
    "Read your own report definitions. Use history with one ID.",
    {
      id: z.uuid().lowercase().optional(),
      history: z.boolean().optional(),
      search: z.string().optional(),
      offset: z.number().int().optional(),
      limit: z.number().int().optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/commerce/opportunities/reports", { query })),
  )
  server.tool(
    "save_opportunity_report",
    "Save or archive a private report definition only with explicit user intent. The dashboard name and position place it on a personal dashboard. Retry with the same key and body.",
    { idempotency_key: z.uuid().lowercase(), record: opportunityReport },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/commerce/opportunities/reports", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "run_opportunity_dashboard",
    "Run a saved report by id and optional revision, or a dashboard by name and optional offset. Returns up to eight current reports in order.",
    {
      id: z.uuid().lowercase().optional(),
      revision: z.number().int().positive().optional(),
      dashboard: z.string().optional(),
      offset: z.number().int().nonnegative().optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/commerce/opportunities/dashboard", { query })),
  )
  server.tool(
    "list_opportunity_stages",
    "List the stages this company defined for its sales opportunities, in their order. Each stage has an outcome (open, won or lost), a probability in whole percent that weights the sales target forecast, a position and a status. Read this before save_opportunity, which needs a stage_id. An empty list means no stage has been registered yet, and an opportunity cannot be recorded until one is. Set history with an ID to read every version.",
    {
      id: z.uuid().lowercase().optional(),
      search: z.string().trim().min(1).max(200).optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/commerce/opportunities/stages", { query })),
  )
  server.tool(
    "save_opportunity_stage",
    "Register or amend a stage of sales opportunities only with explicit user intent. Requires opportunity:stage; opportunity:write alone is not enough. Expected revision 0 registers it. The company chooses its own names, order and probabilities, so ask instead of inventing them. Define one lost stage per kind of loss when the company wants to tell losses apart. A won stage has probability 100 and a lost stage 0. The outcome never changes after registration. A new name or probability applies at once to every opportunity in the stage and to the current forecast, while saved outlook snapshots keep the old ones. Reorder by changing position; two stages may share a position while you swap them. To stop using a stage, set it inactive: opportunities already in it stay and still count, but none can move into it. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: opportunityStageInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/commerce/opportunities/stages", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "delete_opportunity_stage",
    "Delete a stage of sales opportunities with all its versions only with explicit user intent. Requires opportunity:stage. A stage that any opportunity has ever been in is refused; set it inactive instead. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404.",
    { id: z.uuid().lowercase(), expected_revision: z.number().int().positive().max(2147483647) },
    toolAnnotations.destructive,
    async ({ id, expected_revision }) =>
      jsonResult(
        await apiRequest(`/commerce/opportunities/stages/${segment(id)}`, {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
}
