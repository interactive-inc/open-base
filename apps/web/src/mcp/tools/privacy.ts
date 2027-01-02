import { privacyNoticeInputSchema } from "@/api/http/compliance/privacy-notice-input"
import { privacyProvisionInputSchema } from "@/api/http/compliance/privacy-provision-input"
import { privacyRequestInputSchema } from "@/api/http/compliance/privacy-request-input"
import { privacyVerificationInputSchema } from "@/api/http/compliance/privacy-verification-input"
import { privacyErasureCommandSchema } from "@/api/http/compliance/privacy-erasure-command"
import { privacyDisclosureCommandSchema } from "@/api/http/compliance/privacy-disclosure-command"
import { privacyActionCommandSchema } from "@/api/http/compliance/privacy-action-command"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"

const root = "/compliance/privacy-requests"
const path = (id: string, resource: string) => `${root}/${segment(id)}/${resource}`
const range = {
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}
const page = { id: z.uuid().lowercase().optional(), history: z.boolean().optional(), ...range }

/** 個人情報の請求、本人確認、対応の記録、第三者提供と受領の記録、保有個人データの公表事項。 */
export function registerPrivacyTools(server: McpServer) {
  const post = (target: string, idempotencyKey: string, json: unknown) =>
    apiRequest(target, { method: "POST", json, idempotencyKey })
  server.tool(
    "list_privacy_requests",
    "List personal data requests (disclosure, correction, suspension, erasure, stopping third-party provision, disclosure of provision records): requester (an external person, an employee, or an unknown requester kept as given), optional legal or delegated agent, scope, received time, the due date the user set, status (received, verifying, in_progress, responded, partially_responded, refused, withdrawn), a proposal for refusing or responding in part with its approval_payload, and the response. Filter by requester, kind or status; there is no name search. Reads record the IDs and revisions in the audit.",
    {
      ...page,
      person_id: z.uuid().lowercase().optional(),
      employee_id: z
        .string()
        .regex(/^\S{1,128}$/)
        .optional(),
      kind: privacyRequestInputSchema.shape.kind.optional(),
      status: privacyRequestInputSchema.shape.status.optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(root, { query })),
  )
  server.tool(
    "save_privacy_request",
    "Record a personal data request or a new version of it only with explicit user intent. Expected revision 0 records it as received; kind, requester, agent and received time never change. The due date is set by the user, not computed. responded and partially_responded need in_progress and a verified identity (and agent). Refusing or responding in part is a human decision: write the outcome and reason in proposal, have the person who recorded that version submit approval_payload as a System application, and after someone else approves it a person records refused or partially_responded with the application_number in their own session; agents cannot record the final outcome. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: privacyRequestInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) => jsonResult(await post(root, idempotency_key, record)),
  )
  server.tool(
    "list_privacy_verifications",
    "Read the identity verifications of a personal data request: subject (requester or agent), method, result and verification time, with the account that recorded it. The latest record per subject counts.",
    { request_id: z.uuid().lowercase(), ...range },
    toolAnnotations.readOnly,
    async ({ request_id, ...query }) =>
      jsonResult(await apiRequest(path(request_id, "verifications"), { query })),
  )
  server.tool(
    "record_privacy_verification",
    "Record an identity verification of a personal data request only with explicit user intent. A person records it in their own session; agents are refused. The result is the person's judgement; document authenticity is not checked here. Verifying an agent needs a request with an agent. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: privacyVerificationInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(await post(path(record.request_id, "verifications"), idempotency_key, record)),
  )
  server.tool(
    "list_privacy_actions",
    "Read what was done for a personal data request: references to exported records (IDs and revisions, never copies), references to corrections made in the owning context, suspended scopes, and erasure hand-offs with their outcome or the reason erasure is blocked.",
    { request_id: z.uuid().lowercase(), ...range },
    toolAnnotations.readOnly,
    async ({ request_id, ...query }) =>
      jsonResult(await apiRequest(path(request_id, "actions"), { query })),
  )
  server.tool(
    "record_privacy_action",
    "Record a correction reference or a suspended scope for a verified, open personal data request only with explicit user intent. Make the correction first with the owning context's own tool, then reference the corrected revision (person revision, employee revision, inquiry correction entry, or another owner as text). Suspension covers use or third-party provision. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: privacyActionCommandSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(await post(path(record.request_id, "actions"), idempotency_key, record)),
  )
  server.tool(
    "export_personal_data",
    "Export the requester's records for a verified disclosure request only with explicit user intent: inquiries (needs the inquiry feature and inquiry:disclose), third-party provision and receipt records, and shareholder register entries linked to the requester person (needs the shareholder feature and shareholder:personal:read). High risk. The export is returned once and audited; the request keeps only the IDs and revisions. A retry with the same key returns the stored references without exporting again.",
    { idempotency_key: z.uuid().lowercase(), record: privacyDisclosureCommandSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(await post(path(record.request_id, "disclosures"), idempotency_key, record)),
  )
  server.tool(
    "hand_off_privacy_erasure",
    "Hand an erasure for a verified erasure or suspension request to the owning context only with explicit user intent; nothing is deleted here. An employee goes to the personal data erasure application (needs personal_data:erase and an erasure template), an inquiry to the inquiry erasure, which may report a retention conflict. A shareholder register entry must be linked to the requester person (needs the shareholder feature and shareholder:personal:read) and is recorded as statutory retention, because the register keeps the entry. Preserved data is recorded as a legal hold. Health records require a designated human handler to reauthenticate and use the separate health-erasures endpoint after reviewing preservation. This tool cannot erase health records. Use blocked to record a known legal hold or statutory retention instead of handing off. High risk. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: privacyErasureCommandSchema },
    toolAnnotations.destructive,
    async ({ idempotency_key, record }) =>
      jsonResult(await post(path(record.request_id, "erasures"), idempotency_key, record)),
  )
  server.tool(
    "list_personal_data_provisions",
    "List records of personal data provided to or received from third parties: counterparty, representative, country, people concerned, data items, legal basis, recording method (each, bulk, or substituted by a contract with its reference), first and last dates, the provider's acquisition for receipts, and the retention date. High risk. Filter by person, employee, counterparty organization, direction or retention_ended_before (exclusive); reads record the IDs and revisions in the audit.",
    {
      ...page,
      person_id: z.uuid().lowercase().optional(),
      employee_id: z
        .string()
        .regex(/^\S{1,128}$/)
        .optional(),
      organization_id: z.uuid().lowercase().optional(),
      retention_ended_before: z.iso.date().optional(),
      direction: z.enum(["provided", "received"]).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/compliance/privacy-provisions", { query })),
  )
  server.tool(
    "save_personal_data_provision",
    "Record a third-party provision or receipt record, or a correcting version, only with explicit user intent. The direction never changes. A contract substitute needs consent and a contract reference and is kept 1 year after the last date; bulk records (not for opt-out) and per-provision records are kept 3 years. Receipts need how the provider obtained the data, and opt-out receipts whether the provider's notice is published. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: privacyProvisionInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(await post("/compliance/privacy-provisions", idempotency_key, record)),
  )
  server.tool(
    "list_privacy_notices",
    "List versions of the published matters about retained personal data, with who recorded each version and when.",
    { ...page, search: z.string().trim().min(1).max(200).optional() },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/compliance/privacy-notices", { query })),
  )
  server.tool(
    "save_privacy_notice",
    "Record a new version of the published matters about retained personal data only with explicit user intent. Earlier versions stay; the published date cannot be in the future. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: privacyNoticeInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(await post("/compliance/privacy-notices", idempotency_key, record)),
  )
}
