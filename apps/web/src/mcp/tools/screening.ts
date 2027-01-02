import { screeningInputSchema } from "@/api/http/external/screening-input"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"

const root = "/external/screenings"

/** 取引前の確認。人が確かめたことを記録する。照会はせず、取引してよいかも決めない。 */
export function registerScreeningTools(server: McpServer) {
  server.tool(
    "list_counterparty_screenings",
    "List checks made on external organizations and people before doing business with them: status (requested, completed or cancelled), result (clear or concern), checked_on, valid_until, method and note. Filter by organization_id or person_id, and by status; status requested lists what is still waiting for a check. With either party ID and history off, clearance gives the current status (review or clear), earliest expiry and source revisions for the latest check date across all pages and filters. There is no text search. The history of one record keeps every earlier result. A result never says whether to do business with the party. Needs screening:read; screening:request alone cannot read results. Reads record the IDs and revisions in the audit, never the party or the result.",
    {
      id: z.uuid().lowercase().optional(),
      organization_id: z.uuid().lowercase().optional(),
      person_id: z.uuid().lowercase().optional(),
      status: z.enum(["requested", "completed", "cancelled"]).optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(root, { query })),
  )
  server.tool(
    "save_counterparty_screening",
    "Ask for, record, correct or cancel a check only with explicit user intent. Expected revision 0 with status requested asks someone to check a party and needs only screening:request; one party can have one open request, and the answer never tells you a result. status completed records what a person found: result clear or concern, checked_on (never after today), valid_until when an expiry was decided, and method for how it was checked. Never decide a result yourself; this makes no lookup. Send null for result, checked_on, valid_until and method in any other status. The party never changes: when a result was recorded for the wrong party, set status cancelled, which stops it from counting and keeps the history. A cancelled record takes no more versions; make a new record for a new check. Do not write criminal records or beliefs of a person in note. reason tells why this version was added and is always required. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: screeningInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(root, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
  server.tool(
    "delete_counterparty_screening",
    "Delete a request that never had a result, with all its versions. A record that ever had a result is kept and refused with screening_result_retained; correct or cancel it instead. One that has a file on it is refused with screening_referenced: unlink or delete the file first. Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404. The deletion is kept in the audit log.",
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
