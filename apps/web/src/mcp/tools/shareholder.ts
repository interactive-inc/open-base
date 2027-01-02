import { shareClassInputSchema } from "@/api/http/governance/share-class-input"
import { shareholderInputSchema } from "@/api/http/governance/shareholder-input"
import { shareholderInspectionInputSchema } from "@/api/http/governance/shareholder-inspection-input"
import { shareholderLinkInputSchema } from "@/api/http/governance/shareholder-link-input"
import { shareholderMovementInputSchema } from "@/api/http/governance/shareholder-movement-input"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { jsonResult } from "@/mcp/lib/json-result"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"

/** 閲覧と謄写の請求の状態。 */
const shareholderInspectionStatusSchema = z.enum(["received", "complied", "refused"])

const root = "/governance"
const range = {
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}

/** 株主名簿。株式の種類、名簿の記載、結び付け、異動、ある日の名簿、閲覧と謄写の請求。 */
export function registerShareholderTools(server: McpServer) {
  const post = (target: string, idempotencyKey: string, json: unknown) =>
    apiRequest(target, { method: "POST", json, idempotencyKey })
  server.tool(
    "list_share_classes",
    "List share classes of the shareholder register with name, issued shares and effective date. Pass an id with history true for every version. Reads record the IDs and revisions in the audit.",
    { id: z.uuid().lowercase().optional(), history: z.boolean().optional(), ...range },
    toolAnnotations.readOnly,
    async ({ history, ...query }) =>
      jsonResult(
        await apiRequest(`${root}/shareholder-classes`, {
          query: { ...query, ...(history === undefined ? {} : { history: String(history) }) },
        }),
      ),
  )
  server.tool(
    "save_share_class",
    "Record a share class or a new version of it only with explicit user intent: name, issued shares at the effective date and a reason. The effective date is never before the previous version or the last recorded movement. Recording common stock as one class is required even without class shares. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: shareClassInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(await post(`${root}/shareholder-classes`, idempotency_key, record)),
  )
  server.tool(
    "list_shareholders",
    "List the latest version of shareholder register entries. Names and addresses of individual shareholders are returned only with the personal-data permission; otherwise only the entry ID, revision and kind. There is no search by name or address. Reads record the IDs and revisions in the audit.",
    { id: z.uuid().lowercase().optional(), ...range },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(`${root}/shareholders`, { query })),
  )
  server.tool(
    "get_shareholder",
    "Read one shareholder register entry: every version, the link versions to an external person or organization and the current holdings per class with acquired date and certificate numbers. Individual entries and their links are withheld without the personal-data permission; holdings are always returned. Reads record the IDs and revisions in the audit.",
    { shareholder_id: z.uuid().lowercase() },
    toolAnnotations.readOnly,
    async ({ shareholder_id }) =>
      jsonResult(await apiRequest(`${root}/shareholders/${segment(shareholder_id)}`)),
  )
  server.tool(
    "save_shareholder",
    "Record a shareholder register entry or a new version only with explicit user intent: individual or corporation (fixed), the name and address exactly as written in the register, an effective date not before the previous version and a reason. Entries are never matched to external people, organizations or employees automatically. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: shareholderInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(await post(`${root}/shareholders`, idempotency_key, record)),
  )
  server.tool(
    "link_shareholder",
    "Link a shareholder register entry to an external person or organization, or unlink it with subject null, only with explicit user intent and the evidence a person checked. Never link on a name or address match. A person records it in their own session; agents are refused. The entry keeps its own name and address. High risk. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: shareholderLinkInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await post(
          `${root}/shareholders/${segment(record.shareholder_id)}/links`,
          idempotency_key,
          record,
        ),
      ),
  )
  server.tool(
    "list_share_movements",
    "List share movements (transfer, issuance, cancellation, split, consolidation, other) with the effective date, lines of share changes per shareholder and class, evidence documents and the recorded decision. Filter by shareholder or class. Reads record the IDs in the audit.",
    {
      id: z.uuid().lowercase().optional(),
      shareholder_id: z.uuid().lowercase().optional(),
      class_id: z.uuid().lowercase().optional(),
      ...range,
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(`${root}/shareholder-movements`, { query })),
  )
  server.tool(
    "record_share_movement",
    "Record a share movement only with explicit user intent: kind, effective date (not before the last recorded movement, not in the future), lines of share changes (increases carry the acquired date), evidence documents and optionally who decided it with a reference. Holdings may never go negative and the held total of each touched class must equal its issued shares at the effective date. Transfer approval and registration are not judged here, only recorded. Certificate numbers only when the company issues certificates. A person records it in their own session; agents are refused. Correct mistakes with a reverse movement. High risk. Retry with the same body and key.",
    {
      idempotency_key: z.uuid().lowercase(),
      record: shareholderMovementInputSchema,
    },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(await post(`${root}/shareholder-movements`, idempotency_key, record)),
  )
  server.tool(
    "get_shareholder_register",
    "Read the shareholder register as of a date (default today in the company time zone): overall balanced flag, share classes with issued shares, held shares and difference_shares (issued minus held), and shareholders holding shares on that date with the entry version effective that day. Individual names and addresses only with the personal-data permission. Reads record the IDs and revisions in the audit.",
    { as_of: z.iso.date().optional() },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(`${root}/shareholder-register`, { query })),
  )
  server.tool(
    "list_shareholder_register_inspections",
    "List requests to inspect or copy the shareholder register with requester type, stated reason, received date, status, response date, refusal reason and who responded. Requester names only with the personal-data permission. Pass an id with history true for every version. Reads record the IDs and revisions in the audit.",
    {
      id: z.uuid().lowercase().optional(),
      status: shareholderInspectionStatusSchema.optional(),
      history: z.boolean().optional(),
      ...range,
    },
    toolAnnotations.readOnly,
    async ({ history, ...query }) =>
      jsonResult(
        await apiRequest(`${root}/shareholder-inspections`, {
          query: { ...query, ...(history === undefined ? {} : { history: String(history) }) },
        }),
      ),
  )
  server.tool(
    "save_shareholder_register_inspection",
    "Record a request to inspect or copy the shareholder register, or the response to it, only with explicit user intent. The requester (shareholder, creditor or other with a name), kinds, stated reason and received date never change. A response is complied or refused with the responded date; a refusal names one reason from the Companies Act article 125 paragraph 3 and is recorded by a person in their own session; agents are refused. Whether to refuse is never judged here. Answered requests take no further versions. Retry with the same body and key.",
    {
      idempotency_key: z.uuid().lowercase(),
      record: shareholderInspectionInputSchema,
    },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(await post(`${root}/shareholder-inspections`, idempotency_key, record)),
  )
}
