import { meetingInputSchema } from "@/api/http/governance/meeting-input"
import { meetingResolutionInputSchema } from "@/api/http/governance/meeting-resolution-input"
import { minutesInputSchema } from "@/api/http/governance/minutes-input"
import { minutesSignatureInputSchema } from "@/api/http/governance/minutes-signature-input"
import { resolutionArticlesInputSchema } from "@/api/http/governance/resolution-articles-input"
import { resolutionInspectionInputSchema } from "@/api/http/governance/resolution-inspection-input"
import { writtenConsentInputSchema } from "@/api/http/governance/written-consent-input"
import { writtenResolutionInputSchema } from "@/api/http/governance/written-resolution-input"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { jsonResult } from "@/mcp/lib/json-result"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"

/** 会議体。株主総会（shareholders）、取締役会（board）、監査役会（audit_board）。 */
const meetingBodySchema = z.enum(["shareholders", "board", "audit_board"])

/** 会議の状態。予定、開催した、取りやめた。取りやめた会議には版を足さない。 */
const meetingStatusSchema = z.enum(["scheduled", "held", "cancelled"])

/** 閲覧と謄写の請求の状態。 */
const resolutionInspectionStatusSchema = z.enum(["received", "complied", "refused"])

const root = "/governance"
const range = {
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}

/** 株主総会、取締役会、監査役会。会議、議題の結果、議事録と署名、決議の省略、定款の定め、閲覧と謄写の請求。 */
export function registerResolutionTools(server: McpServer) {
  const post = (target: string, idempotencyKey: string, json: unknown) =>
    apiRequest(target, { method: "POST", json, idempotencyKey })
  server.tool(
    "list_corporate_meetings",
    "List the latest version of shareholders' meetings, board meetings and audit board meetings with date, place or online method, chair, attendees with their frozen officer term or register versions (kind, outside flag, representative director term) and agenda. Filter by body and status. Reads record the IDs and revisions in the audit.",
    {
      body: meetingBodySchema.optional(),
      status: meetingStatusSchema.optional(),
      ...range,
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(`${root}/meetings`, { query })),
  )
  server.tool(
    "get_corporate_meeting",
    "Read one meeting: every version, the result versions per agenda item, the minutes versions, signature records (use get_record_attachment_url with kind meeting_minutes, meeting ID and minutes revision for originals and verification documents; confirmed minutes use signatures of the preceding draft), the last day to keep the minutes at the head office and branches, and the directors and auditors who still lack a verified signature on the current draft. Recorded audit board votes are compared with the number of auditors frozen on the referenced meeting version. Validity is never judged. Reads record the IDs and revisions in the audit.",
    { meeting_id: z.uuid().lowercase() },
    toolAnnotations.readOnly,
    async ({ meeting_id }) =>
      jsonResult(await apiRequest(`${root}/meetings/${segment(meeting_id)}`)),
  )
  server.tool(
    "save_corporate_meeting",
    "Record a shareholders', board or audit board meeting or a new version only with explicit user intent: body (fixed), date and times, place or online method, chair, attendees and agenda, and status scheduled, held or cancelled. Directors, auditors and accounting advisors point to Company officer terms (officer_id; outside directors and auditors need not be employees) and shareholders to register entries; their versions on the meeting date are frozen with the officer kind and outside flag. A representative director attends on their director term. One person attends once: on a re-election day do not list both the ending and the new term. Shareholder attendees need the shareholder register feature and its read permission. Cancelled meetings take no versions and held meetings never go back. Notice, quorum and validity are not judged. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: meetingInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(await post(`${root}/meetings`, idempotency_key, record)),
  )
  server.tool(
    "record_resolution_result",
    "Record the result of one agenda item of a held meeting only with explicit user intent: adopted, rejected or withdrawn for a resolution item, reported for a report item, optional vote counts and directors with a special interest. Not while the minutes are confirmed; start a correction draft first. A person records it in their own session; agents are refused. Validity is never judged. High risk. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: meetingResolutionInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await post(
          `${root}/meetings/${segment(record.meeting_id)}/resolutions`,
          idempotency_key,
          record,
        ),
      ),
  )
  server.tool(
    "save_meeting_minutes",
    "Record a minutes version for a held meeting only with explicit user intent. Drafts may change freely. Confirming repeats the latest draft unchanged, needs a result for every agenda item, and for a board meeting a verified signature record of every attending director and auditor on that draft. Audit boards need every attending auditor’s verified signature. A person confirms in their own session and agents are refused (high risk). Confirmed minutes never change: correct them with a new draft carrying a correction reason. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: minutesInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await post(
          `${root}/meetings/${segment(record.meeting_id)}/minutes`,
          idempotency_key,
          record,
        ),
      ),
  )
  server.tool(
    "record_meeting_minutes_signature",
    "Record a signature of an attending director or auditor on the latest minutes draft only with explicit user intent: method (signature or name and seal for paper, electronic signature for electronic minutes) and the result of a verification done elsewhere with the attachment ID and hash. This tool never signs or verifies. A later record of the same person replaces the earlier one. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: minutesSignatureInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await post(
          `${root}/meetings/${segment(record.meeting_id)}/signatures`,
          idempotency_key,
          record,
        ),
      ),
  )
  server.tool(
    "list_written_resolutions",
    "List the latest version of written resolutions (resolutions without a meeting) with proposer, targets and auditors and their frozen versions. Filter by body. Reads record the IDs and revisions in the audit.",
    { body: meetingBodySchema.optional(), ...range },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(`${root}/written-resolutions`, { query })),
  )
  server.tool(
    "get_written_resolution",
    "Read one written resolution: every version, the consents and objections with the time each arrived, and its state: pending with the missing targets, objected by an auditor, withdrawn, or resolved with the time the last consent arrived, the resolution date and the last day to keep the consents. Reads record the IDs and revisions in the audit.",
    { written_resolution_id: z.uuid().lowercase() },
    toolAnnotations.readOnly,
    async ({ written_resolution_id }) =>
      jsonResult(await apiRequest(`${root}/written-resolutions/${segment(written_resolution_id)}`)),
  )
  server.tool(
    "save_written_resolution",
    "Record a written resolution proposal or a new version only with explicit user intent: body (fixed), proposed date, proposer, subject and content, targets (directors for the board, shareholders for shareholders) and auditors for the board, directors and auditors by Company officer term (officer_id); their versions on the proposed date are frozen and one person counts once even on a re-election day. A board proposal needs articles of incorporation that allow it on the proposed date. Once any consent is recorded only withdrawing without changes is allowed. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: writtenResolutionInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(await post(`${root}/written-resolutions`, idempotency_key, record)),
  )
  server.tool(
    "record_resolution_consent",
    "Record a target's consent or an auditor's objection to the latest version of a written resolution only with explicit user intent, with the time it arrived and the document reference. One per person; nothing after the proposal is resolved or objected. It is resolved only when every target consents, at the time the last consent arrived. A person records it in their own session; agents are refused. High risk. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: writtenConsentInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await post(
          `${root}/written-resolutions/${segment(record.written_resolution_id)}/consents`,
          idempotency_key,
          record,
        ),
      ),
  )
  server.tool(
    "list_resolution_policies",
    "List every version of whether the articles of incorporation allow board resolutions without a meeting, with effective date and article reference.",
    {},
    toolAnnotations.readOnly,
    async () => jsonResult(await apiRequest(`${root}/resolution-articles`)),
  )
  server.tool(
    "save_resolution_policy",
    "Record a new version of whether the articles of incorporation allow board resolutions without a meeting only with explicit user intent, with the effective date (never before the previous version), the article reference and a reason. The articles are never interpreted. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: resolutionArticlesInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(await post(`${root}/resolution-articles`, idempotency_key, record)),
  )
  server.tool(
    "list_resolution_inspections",
    "List requests to inspect or copy minutes or written resolution documents with requester type, kinds, stated reason, received date, court permission reference, status, response date and refusal reason. Requester names only with the inspection permission. Pass an id with history true for every version. Reads record the IDs and revisions in the audit.",
    {
      id: z.uuid().lowercase().optional(),
      status: resolutionInspectionStatusSchema.optional(),
      history: z.boolean().optional(),
      ...range,
    },
    toolAnnotations.readOnly,
    async ({ history, ...query }) =>
      jsonResult(
        await apiRequest(`${root}/resolution-inspections`, {
          query: { ...query, ...(history === undefined ? {} : { history: String(history) }) },
        }),
      ),
  )
  server.tool(
    "save_resolution_inspection",
    "Record a request to inspect or copy recorded minutes or a written resolution, or the response to it, only with explicit user intent. The target, requester, kinds, stated reason, received date and court permission reference never change. A response is complied or refused with the responded date; a refusal carries its reason and is recorded by a person in their own session; agents are refused. Whether to refuse or whether court permission is needed is never judged here. Answered requests take no further versions. Retry with the same body and key.",
    {
      idempotency_key: z.uuid().lowercase(),
      record: resolutionInspectionInputSchema,
    },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(await post(`${root}/resolution-inspections`, idempotency_key, record)),
  )
}
