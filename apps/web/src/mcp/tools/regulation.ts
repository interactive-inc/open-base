import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { jsonResult } from "@/mcp/lib/json-result"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"
import { regulationAcknowledgmentCommandSchema } from "@/api/http/governance/regulation-acknowledgment.schema"
import { regulationInputSchema } from "@/api/http/governance/regulation-input"
import { regulationEventCommandSchema } from "@/api/http/governance/regulation-event.schema"

/** 規程と協定の種類。 */
const regulationKindSchema = z.enum(["work_rules", "rule", "overtime_agreement", "agreement"])

const path = (id: string, resource: string) => `/governance/regulations/${segment(id)}/${resource}`

/**
 * 規程と労使協定の版、周知や届出などの手続きの記録、従業員の確認。確定は承認を受けてから記録し、このツールは承認
 * しない。手続きが法令に足りるかは判定しない。
 */
export function registerRegulationTools(server: McpServer) {
  server.tool(
    "list_regulations",
    "List work rules, other internal rules and labor-management agreements with every version field: kind, title, body, effective dates, agreed limit values, original documents fixed by hash and name, the renewal owner, status and the last established version. Drafts include the approval_payload to submit as an application request. Set status, kind or expires_by (the last established version ends on or before that date) to narrow, search to match the title, and history with an ID to read every version. get_record_attachment_url gives the URL that saves an original.",
    {
      id: z.uuid().lowercase().optional(),
      search: z.string().trim().min(1).max(200).optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
      status: z.enum(["draft", "established", "cancelled"]).optional(),
      kind: regulationKindSchema.optional(),
      expires_by: z.iso.date().optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/governance/regulations", { query })),
  )
  server.tool(
    "save_regulation",
    "Draft, establish or cancel a version of a rule or agreement only with explicit user intent. Expected revision 0 drafts it; the kind never changes. Limits and a renewal owner belong to agreements only, and an overtime agreement needs an end date. Use the exact employee ID from the company directory for renewal.owner_employee_id. Original documents are uploaded attachments fixed by hash and name. Establish only a draft revision another person approved, with its application number; this tool cannot approve. An established version never changes: amend by adding a draft with an amendment summary and an effective date after the last established version, then establish it. Only a rule never established can be cancelled. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: regulationInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/governance/regulations", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "list_effective_regulations",
    "List the established version of each rule and agreement in effect on a date (today if omitted) that has a notice recorded by that date, with its body, limits, version number and whether you acknowledged it. A version in effect without a notice is withheld and never passed as in effect; readers of every version also see the withheld ones. Use the returned regulation ID, revision and version when another record relies on a limit. get_record_attachment_url gives the URL that saves an original of a returned version.",
    { on: z.iso.date().optional(), kind: regulationKindSchema.optional() },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/governance/regulations/effective", { query })),
  )
  server.tool(
    "list_regulation_events",
    "List the procedure records of a rule or agreement: notices with their method and date, filings, consultations such as the majority representative's opinion, renewal reminders and retractions of mistaken records.",
    { id: z.uuid().lowercase() },
    toolAnnotations.readOnly,
    async ({ id }) => jsonResult(await apiRequest(path(id, "events"))),
  )
  server.tool(
    "record_regulation_event",
    "Record a procedure fact for a rule or agreement only with explicit user intent. Notices (posting, delivery or electronic) and filings name an established revision and a date not after today; consultations may name a draft. Attach an optional original document to a filing or consultation. Only regulation readers can retrieve this evidence. Set target_employee_ids on a notice to fix its intended audience on the date, without changing access rights. For new hires, record a separate notice on the same revision with their employee IDs after actual delivery. A reminder notifies the renewal owner of the last established agreement, from notice_days before its end date until the end date. Retract a mistaken notice, filing or consultation with a reason; records are never edited. The base records facts and dates only and does not judge whether a procedure is sufficient. Retry with the same body and key.",
    {
      idempotency_key: z.uuid().lowercase(),
      id: z.uuid().lowercase(),
      record: regulationEventCommandSchema,
    },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, id, record }) =>
      jsonResult(
        await apiRequest(path(id, "events"), {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "list_regulation_acknowledgments",
    "Show, for readers of every version, which employees acknowledged which established version of a rule or agreement and when. With coverage_revision return the counts and pending employee IDs for the explicit audience of notices still in effect for that revision.",
    {
      id: z.uuid().lowercase(),
      coverage_revision: z.number().int().min(1).max(2147483647).optional(),
    },
    toolAnnotations.readOnly,
    async ({ id, ...query }) =>
      jsonResult(await apiRequest(path(id, "acknowledgments"), { query })),
  )
  server.tool(
    "acknowledge_regulation",
    "Record that you read an established version of a rule or agreement that has a notice, only with explicit user intent that you have read it. Retry with the same body and key; a second acknowledgment of the same version returns the first.",
    {
      idempotency_key: z.uuid().lowercase(),
      id: z.uuid().lowercase(),
      record: regulationAcknowledgmentCommandSchema,
    },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, id, record }) =>
      jsonResult(
        await apiRequest(path(id, "acknowledgments"), {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
}
