import { creditLimitInputSchema } from "@/api/http/external/credit-limit-input"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { apiRequest } from "@/mcp/lib/api-request"

const root = "/external/credit-limits"

/** 与信の限度額。会社が決めた額と、その承認を記録する。信用調査はしない。 */
export function registerCreditLimitTools(server: McpServer) {
  server.tool(
    "list_credit_limits",
    "List decisions on how much each counterparty may buy on credit: currency, limit_minor in the smallest unit of the currency, effective_on, review_on, basis and status (requested, approved or withdrawn). One record is one decision; a new amount is a new record. Without credit_limit:read you see only your own requests. A requested record carries approval_payload, the body to submit to the approval procedure. With credit_limit:read, pass review_by for decisions in force today with review dates up to and including that date, earliest first. Omit history and status. Use get_effective_credit_limit for the amount in effect on a day. Reads record the IDs and revisions in the audit, never amounts, names or search words.",
    {
      id: z.uuid().lowercase().optional(),
      counterparty_id: z.uuid().lowercase().optional(),
      review_by: z.iso.date().optional(),
      status: z.enum(["requested", "approved", "withdrawn"]).optional(),
      search: z.string().trim().min(1).max(200).optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(root, { query })),
  )
  server.tool(
    "get_effective_credit_limit",
    "Read the approved credit limits of one counterparty in effect on a day (today when on is omitted), at most one per currency. An empty list means no limit was ever decided; limit_minor 0 means nothing is sold on credit. A limit stays in effect after review_on until the next decision. Receivables and open orders are not subtracted.",
    { counterparty_id: z.uuid().lowercase(), on: z.iso.date().optional() },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(`${root}/effective`, { query })),
  )
  server.tool(
    "save_credit_limit",
    "Request, correct, withdraw or record the approval of a credit limit only with explicit user intent. Expected revision 0 with status requested makes a request; only one request per counterparty and currency can be open. Copy counterparty_revision and counterparty_name from a fresh counterparty read. Then submit the approval_payload from list_credit_limits to the approval procedure as the person who made the request; someone else must approve it. Record the result with status approved, the application_number and otherwise unchanged fields. Only the requester can correct a request, and a corrected request needs a new approval. status withdrawn ends an open request. An approved or withdrawn record never changes; make a new record for a new amount. basis tells the approver why this amount is right; reason tells why this version was added and is always required. This never runs a credit check. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: creditLimitInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(root, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
}
