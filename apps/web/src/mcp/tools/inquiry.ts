import { InquiryErasureValue } from "@open-base/core/support/inquiry/domain/values/inquiry-erasure.value"
import { InquiryHarassmentValue } from "@open-base/core/support/inquiry/domain/values/inquiry-harassment.value"
import { InquiryLinkValue } from "@open-base/core/support/inquiry/domain/values/inquiry-link.value"
import { InquiryEntryValue } from "@open-base/core/support/inquiry/domain/values/inquiry-entry.value"
import { InquiryChangeValue } from "@open-base/core/support/inquiry/domain/values/inquiry-change.value"
import { inquiryFieldsRules } from "@open-base/core/support/inquiry/lib/inquiry-fields-rules"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { destructive, readOnly, write } from "@/mcp/lib/api-tool"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"

const root = "/support/inquiries"
const path = (id: string, resource: string) => `${root}/${segment(id)}/${resource}`
const range = {
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}
const page = { id: z.uuid().optional(), history: z.boolean().optional(), ...range }

/**
 * 問い合わせと対応の経過、台帳にいない相手の結び付け、カスタマーハラスメントの事案、本人の情報の開示と内容の消去。
 * 回答は記録するだけで送らない。内部通報は受け付けない。
 */
export function registerInquiryTools(server: McpServer) {
  server.tool(
    "support_inquiry_records",
    "List inquiries: subject, channel, received time, requester (an external person with an optional contact channel, organization, counterparty, employee, or an unknown requester whose name and address are kept as given), consumer or business, assignee principal and status (new, in_progress, waiting_on_customer, resolved, closed, reopened). Filter by requester, assignee or status; search matches the subject. Inquiries with an escalated harassment case are hidden unless you hold inquiry:escalated:read. Reads record the inquiry IDs and revisions in the audit.",
    {
      ...page,
      search: z.string().trim().min(1).max(200).optional(),
      person_id: z.uuid().optional(),
      organization_id: z.uuid().optional(),
      counterparty_id: z.uuid().optional(),
      employee_id: z.uuid().optional(),
      assignee_id: z.uuid().optional(),
      status: z.enum(inquiryFieldsRules.INQUIRY_STATUSES).optional(),
    },
    readOnly,
    async (query) => jsonResult(await apiRequest(root, { query })),
  )
  server.tool(
    "support_inquiry_save",
    "Record an inquiry or a new version of it only with explicit user intent. Expected revision 0 records it with status new; subject, body, channel, received time and requester never change afterwards. Status moves new or reopened to in_progress, waiting_on_customer, resolved or closed; resolved or closed only to reopened, which continues the same inquiry. Assignee must be an active human or agent principal. Text containing a 12-digit personal number is rejected. Do not record whistleblowing reports here. Retry with the same body and key.",
    { idempotency_key: z.uuid(), record: InquiryChangeValue.schema },
    { ...write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(root, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
  server.tool(
    "support_inquiry_entries",
    "Read the responses and internal notes of an inquiry in the order they were recorded. A correction is a new entry pointing at the corrected one (corrects_id); the original stays. Reads record the entry IDs in the audit, never the text.",
    { inquiry_id: z.uuid(), ...range },
    readOnly,
    async ({ inquiry_id, ...query }) =>
      jsonResult(await apiRequest(path(inquiry_id, "entries"), { query })),
  )
  server.tool(
    "support_inquiry_entry_append",
    "Append a response or an internal note to an inquiry only with explicit user intent. Entries are append-only: to correct one, append a new entry of the same kind with corrects_id; each entry can be corrected once. A response records what was answered and its channel; it is not sent from here. Marketing content does not belong in replies. Closed inquiries take no entries until reopened. Text containing a 12-digit personal number is rejected. Retry with the same body and key.",
    { idempotency_key: z.uuid(), record: InquiryEntryValue.schema },
    { ...write, idempotentHint: true },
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
    "support_inquiry_links",
    "List proposals and confirmations linking the unknown requester of an inquiry to an external person or organization, with the basis, evidence and status (proposed, confirmed, rejected, withdrawn).",
    { inquiry_id: z.uuid(), ...page },
    readOnly,
    async ({ inquiry_id, ...query }) =>
      jsonResult(await apiRequest(path(inquiry_id, "links"), { query })),
  )
  server.tool(
    "support_inquiry_link_save",
    "Propose, confirm, reject or withdraw a link from the unknown requester of an inquiry to a person or organization only with explicit user intent. Never link by a matching name or email alone. Confirmation needs either a person confirming in their own session (basis human_confirmed; agents can only propose) or an organization whose corporate number equals the one the requester gave (basis corporate_number_match). One confirmed link per inquiry; target and basis never change. Retry with the same body and key.",
    { idempotency_key: z.uuid(), record: InquiryLinkValue.schema },
    { ...write, idempotentHint: true },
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
    "support_inquiry_harassment",
    "Read the customer harassment case of an inquiry: the date it was raised, the employee who raised it, and whether and to which role it was escalated. Escalated cases are visible only with inquiry:escalated:read.",
    { inquiry_id: z.uuid(), history: z.boolean().optional(), ...range },
    readOnly,
    async ({ inquiry_id, ...query }) =>
      jsonResult(await apiRequest(path(inquiry_id, "harassment"), { query })),
  )
  server.tool(
    "support_inquiry_harassment_save",
    "Flag customer harassment on an inquiry, or escalate the flagged case, only with explicit user intent. Expected revision 0 flags it with the date and the employee who raised it; revision 1 escalates it once to the role set by the deployment. Escalation is high risk and hides the inquiry from anyone without inquiry:escalated:read. Retry with the same body and key.",
    { idempotency_key: z.uuid(), record: InquiryHarassmentValue.schema },
    { ...write, idempotentHint: true },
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
    "support_inquiry_disclosure",
    `Export every inquiry of one external person for a disclosure request: inquiries they made and inquiries whose unknown requester was confirmed as them, with all versions, entries, links, harassment cases and erasure tombstones. Up to ${inquiryFieldsRules.MAX_INQUIRY_DISCLOSURE} inquiries per page; escalated cases you cannot read are counted in withheld_escalated. The export is recorded in the audit.`,
    {
      person_id: z.uuid(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(inquiryFieldsRules.MAX_INQUIRY_DISCLOSURE).optional(),
    },
    readOnly,
    async (query) => jsonResult(await apiRequest(`${root}/disclosure`, { query })),
  )
  server.tool(
    "support_inquiry_erase",
    "Erase the text of an inquiry only with explicit user intent: subject, body, reasons, the unknown requester's name and address, entry bodies and link and harassment reasons become null, and a tombstone keeps the basis, actor and time. basis retention_expired needs a closed inquiry past the retention period set by the deployment; basis individual_number removes a personal number that slipped in, at any status. High risk and irreversible. Retry with the same body and key.",
    { idempotency_key: z.uuid(), record: InquiryErasureValue.schema },
    destructive,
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
