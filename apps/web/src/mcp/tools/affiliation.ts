import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { jsonResult, readOnly, segment, write } from "@/mcp/lib/api-tool"
import { apiRequest } from "@/mcp/lib/api-client"
import {
  affiliationCommandSchema,
  affiliationNoteCommandSchema,
  affiliationRoleCommandSchema,
} from "@open-base/core/external/affiliation/domain/affiliation-command"

const root = "/external/affiliations"
const path = (id: string, resource: string) => `${root}/${segment(id)}/${resource}`
const page = {
  id: z.uuid().optional(),
  history: z.boolean().optional(),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}

/**
 * 社外の人物の所属、相手側の決裁の流れでの役割、所属へのメモ。自社が把握した情報で、社内の所属や判断資格とは別に
 * 持つ。役割は根拠と確かめた日を持ち、事実の正本にしない。
 */
export function registerAffiliationTools(server: McpServer) {
  server.tool(
    "external_affiliation_records",
    "List affiliations of people outside your company: which external organization and optional department a person belonged to, with an optional title and a period (start date included, end date excluded) and how it ended (left, transferred to the next affiliation, or unknown). Filter by person, organization or department; search matches the title. Reads record the affiliation IDs and revisions in the audit.",
    {
      ...page,
      search: z.string().trim().min(1).max(200).optional(),
      person_id: z.uuid().optional(),
      organization_id: z.uuid().optional(),
      department_id: z.uuid().optional(),
    },
    readOnly,
    async (query) => jsonResult(await apiRequest(root, { query })),
  )
  server.tool(
    "external_affiliation_save",
    "Record or correct an affiliation only with explicit user intent. Expected revision 0 records it. Concurrent posts are allowed, but the same person, organization and department cannot overlap in time. A department must exist in that organization for the whole period. Person, organization and department never change: record a transfer by adding the next affiliation first, then ending this one on the day the next starts with ending transferred. Void a mistaken affiliation instead of deleting it. Retry with the same body and key.",
    { idempotency_key: z.uuid(), record: affiliationCommandSchema },
    { ...write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(root, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
  server.tool(
    "external_affiliation_role_records",
    "List what you know about the decision role of an affiliation on the other side (drafter, approver, influencer or user), with the evidence (business card, self reported, inferred, meeting, document, other), the date it was checked, and the account that recorded it (actor_account_id). This is recorded knowledge, not a fact or an internal authority.",
    { affiliation_id: z.uuid(), ...page },
    readOnly,
    async ({ affiliation_id, ...query }) =>
      jsonResult(await apiRequest(path(affiliation_id, "roles"), { query })),
  )
  server.tool(
    "external_affiliation_role_save",
    "Record, correct or retract a decision role on an affiliation only with explicit user intent. State the evidence and the date you checked it, never later than today. One active record per role and affiliation; the affiliation and role never change and a retracted role takes no further versions. Retry with the same body and key.",
    { idempotency_key: z.uuid(), record: affiliationRoleCommandSchema },
    { ...write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(path(record.affiliation_id, "roles"), {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "external_affiliation_note_records",
    "Read notes on an affiliation. Notes are personal data: reading needs the note permission and records the note IDs and revisions you read in the audit, never the note text.",
    { affiliation_id: z.uuid(), ...page },
    readOnly,
    async ({ affiliation_id, ...query }) =>
      jsonResult(await apiRequest(path(affiliation_id, "notes"), { query })),
  )
  server.tool(
    "external_affiliation_note_save",
    "Write, correct or retract a note on an affiliation only with explicit user intent. The affiliation never changes and a retracted note takes no further versions. Do not put personal numbers or sensitive personal data in notes. Retry with the same body and key.",
    { idempotency_key: z.uuid(), record: affiliationNoteCommandSchema },
    { ...write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(path(record.affiliation_id, "notes"), {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
}
