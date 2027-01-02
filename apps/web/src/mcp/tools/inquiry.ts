import { inquiryInputSchema } from "@/api/http/support/inquiry-input"
import { inquiryEntryInputSchema } from "@/api/http/support/inquiry-entry-input"
import { inquiryLinkInputSchema } from "@/api/http/support/inquiry-link-input"
import { inquiryHarassmentInputSchema } from "@/api/http/support/inquiry-harassment-input"
import { inquiryErasureInputSchema } from "@/api/http/support/inquiry-erasure-input"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"

const root = "/support/inquiries"
const path = (id: string, resource: string) => `${root}/${segment(id)}/${resource}`
const range = {
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}
const page = { id: z.uuid().lowercase().optional(), history: z.boolean().optional(), ...range }

/**
 * 問い合わせと対応の経過、台帳にいない相手の結び付け、カスタマーハラスメントの事案、本人の情報の開示と内容の消去。
 * 回答は記録するだけで送らない。内部通報は受け付けない。
 */
export function registerInquiryTools(server: McpServer) {
  server.tool(
    "list_inquiry_assignees",
    "List human and agent principals for inquiry assignments. Use an active id as assignee_id. Names can be null. Requires inquiry:read and inquiry:write.",
    { id: z.uuid().lowercase().optional(), ...range },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(root + "/assignees", { query })),
  )
  server.tool(
    "list_inquiries",
    "List inquiries in the order they were received: oldest first when filtered by a status other than closed, so the next one to handle comes first, and newest first otherwise. Each has a subject, body (empty when nothing was written), channel, received time, requester (an external person with an optional contact channel, organization, counterparty, employee, or an unknown requester whose name, company, title, email, phone and address are kept as given; a field missing from an older record means null), consumer or business, assignee principal, the lead and opportunity that came out of it (lead_id, opportunity_id) and status (new, in_progress, waiting_on_customer, resolved, closed, reopened). Filter by requester, assignee, lead, opportunity or status; search matches the subject and the unknown requester's name, company, email or phone, ignoring symbols in phone numbers. Inquiries with an escalated harassment case are hidden unless you hold inquiry:escalated:read. Reads record the inquiry IDs and revisions in the audit. Set retention_review=true with erase permission for closed cases pending erasure, dates and next steps only. Check preservation before erasing. Follow next_offset through all pages before acting.",
    {
      ...page,
      retention_review: z.boolean().optional(),
      search: z.string().trim().min(1).max(200).optional(),
      person_id: z.uuid().lowercase().optional(),
      organization_id: z.uuid().lowercase().optional(),
      counterparty_id: z.uuid().lowercase().optional(),
      employee_id: z
        .string()
        .regex(/^\S{1,128}$/)
        .optional(),
      assignee_id: z.uuid().lowercase().optional(),
      lead_id: z.uuid().lowercase().optional(),
      opportunity_id: z.uuid().lowercase().optional(),
      status: z
        .enum(["new", "in_progress", "waiting_on_customer", "resolved", "closed", "reopened"])
        .optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(root, { query })),
  )
  server.tool(
    "save_inquiry",
    "Record an inquiry or a new version of it only with explicit user intent. Expected revision 0 records it with status new; subject, body, channel, received time and requester never change afterwards. Send an empty body when the requester wrote nothing. An unknown requester needs at least one of name, organization_name, email or phone. Reason is optional. Status moves new or reopened to in_progress, waiting_on_customer, resolved or closed; resolved to closed or reopened; closed only to reopened, which continues the same inquiry. Any status also takes further versions that keep it. Assignee must be an active human or agent principal. When a lead or an opportunity comes out of the inquiry, point at it with lead_id or opportunity_id in any version, even after closing; omit them to keep the previous ones and send null to clear them. A lead or opportunity cannot be deleted while the latest version points at it. Text containing a 12-digit personal number is rejected; the phone field is not checked. Do not record whistleblowing reports here. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: inquiryInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(root, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
  server.tool(
    "list_inquiry_entries",
    "Read the responses and internal notes of an inquiry in the order they were recorded. A correction is a new entry pointing at the corrected one (corrects_id); the original stays. Reads record the entry IDs in the audit, never the text.",
    { inquiry_id: z.uuid().lowercase(), ...range },
    toolAnnotations.readOnly,
    async ({ inquiry_id, ...query }) =>
      jsonResult(await apiRequest(path(inquiry_id, "entries"), { query })),
  )
  server.tool(
    "append_inquiry_entry",
    "Append a response or an internal note to an inquiry only with explicit user intent. Entries are append-only: to correct one, append a new entry of the same kind with corrects_id; each entry can be corrected once. A response records what was answered and its channel; it is not sent from here. Marketing content does not belong in replies. Closed inquiries take no entries until reopened. Text containing a 12-digit personal number is rejected. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: inquiryEntryInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(path(record.inquiry_id, "entries"), {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "list_inquiry_links",
    "List proposals and confirmations linking the unknown requester of an inquiry to an external person or organization, with the basis, evidence and status (proposed, confirmed, rejected, withdrawn).",
    { inquiry_id: z.uuid().lowercase(), ...page },
    toolAnnotations.readOnly,
    async ({ inquiry_id, ...query }) =>
      jsonResult(await apiRequest(path(inquiry_id, "links"), { query })),
  )
  server.tool(
    "save_inquiry_link",
    "Propose, confirm, reject or withdraw a link from the unknown requester of an inquiry to a person or organization only with explicit user intent. Never link by a matching name or email alone. Confirmation needs either a person confirming in their own session (basis human_confirmed; agents can only propose) or an organization whose corporate number equals the one the requester gave (basis corporate_number_match). One confirmed link per inquiry; target and basis never change. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: inquiryLinkInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(path(record.inquiry_id, "links"), {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "get_inquiry_harassment_case",
    "Read the customer harassment case of an inquiry: the date it was raised, the employee who raised it, and whether and to which role it was escalated. Escalated cases are visible only with inquiry:escalated:read.",
    { inquiry_id: z.uuid().lowercase(), history: z.boolean().optional(), ...range },
    toolAnnotations.readOnly,
    async ({ inquiry_id, ...query }) =>
      jsonResult(await apiRequest(path(inquiry_id, "harassment"), { query })),
  )
  server.tool(
    "save_inquiry_harassment_case",
    "Flag customer harassment on an inquiry, or escalate the flagged case, only with explicit user intent. Expected revision 0 flags it with the date and the employee who raised it; revision 1 escalates it once to the role set by the deployment. Escalation is high risk and hides the inquiry from anyone without inquiry:escalated:read. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: inquiryHarassmentInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(path(record.inquiry_id, "harassment"), {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "export_inquiries_for_disclosure",
    `Export every inquiry of one external person for a disclosure request: inquiries they made and inquiries whose unknown requester was confirmed as them, with all versions, entries, links, harassment cases and erasure tombstones. Up to 50 inquiries per page; escalated cases you cannot read are counted in withheld_escalated. The export is recorded in the audit.`,
    {
      person_id: z.uuid().lowercase(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(50).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(`${root}/disclosure`, { query })),
  )
  server.tool(
    "erase_inquiry",
    "Erase the text of an inquiry only with explicit user intent: subject, body, reasons, everything the unknown requester gave except the corporate number, entry bodies and link and harassment reasons become null, and a tombstone keeps the basis, actor and time. basis retention_expired needs a closed inquiry past the retention period set by the deployment; basis individual_number removes a personal number that slipped in, at any status. High risk and irreversible. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: inquiryErasureInputSchema },
    toolAnnotations.destructive,
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(path(record.inquiry_id, "erasure"), {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
}
