import { affiliationInputSchema } from "@/api/http/external/affiliation-input"
import { affiliationRoleInputSchema } from "@/api/http/external/affiliation-role-input"
import { affiliationNoteInputSchema } from "@/api/http/external/affiliation-note-input"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"

const root = "/external/affiliations"
const path = (id: string, resource: string) => `${root}/${segment(id)}/${resource}`
const page = {
  id: z.uuid().lowercase().optional(),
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
    "List affiliations of people outside your company: which external organization and optional department a person belonged to (department_name is the name as written on a card when the department is not registered), with an optional title and a period (start date included, end date excluded; a null start date means it is not known) and how it ended (left, transferred to the next affiliation, or unknown). An affiliation with an ending is over even when ends_on is null, which means the day it ended is not known; it continues only when both are null. Filter by person, organization or department; search matches the title. Reads record the affiliation IDs and revisions in the audit.",
    {
      ...page,
      search: z.string().trim().min(1).max(200).optional(),
      person_id: z.uuid().lowercase().optional(),
      organization_id: z.uuid().lowercase().optional(),
      department_id: z.uuid().lowercase().optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(root, { query })),
  )
  server.tool(
    "external_affiliation_save",
    "Record or correct an affiliation only with explicit user intent. Expected revision 0 records it. Concurrent posts are allowed, but the same person, organization and department cannot overlap in time. Set starts_on to null when the start date is not known instead of guessing one; such an affiliation counts as having no beginning when overlaps are checked and cannot be a transfer target. When you only know that it is over, set ending to left or unknown and leave ends_on null; it is then not checked for overlaps. ending transferred needs ends_on. A department must exist in that organization for the whole period, so an affiliation with a department needs a start date. When the department is not registered, leave department_id null and put its name in department_name; omit department_name to keep the previous name, or send null to clear it. Person, organization and department never change: record a transfer by adding the next affiliation first, then ending this one on the day the next starts with ending transferred. Void a mistaken affiliation instead of deleting it. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: affiliationInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(root, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
  server.tool(
    "external_affiliation_role_records",
    "List what you know about the decision role of an affiliation on the other side (drafter, approver, influencer or user), with the evidence (business card, self reported, inferred, meeting, document, other), the date it was checked, and the account that recorded it (actor_account_id). This is recorded knowledge, not a fact or an internal authority.",
    { affiliation_id: z.uuid().lowercase(), ...page },
    toolAnnotations.readOnly,
    async ({ affiliation_id, ...query }) =>
      jsonResult(await apiRequest(path(affiliation_id, "roles"), { query })),
  )
  server.tool(
    "external_affiliation_role_save",
    "Record, correct or retract a decision role on an affiliation only with explicit user intent. State the evidence and the date you checked it, never later than today. One active record per role and affiliation; the affiliation and role never change and a retracted role takes no further versions. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: affiliationRoleInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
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
    { affiliation_id: z.uuid().lowercase(), ...page },
    toolAnnotations.readOnly,
    async ({ affiliation_id, ...query }) =>
      jsonResult(await apiRequest(path(affiliation_id, "notes"), { query })),
  )
  server.tool(
    "external_affiliation_note_save",
    "Write, correct or retract a note on an affiliation only with explicit user intent. The affiliation never changes and a retracted note takes no further versions. Do not put personal numbers or sensitive personal data in notes. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: affiliationNoteInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(path(record.affiliation_id, "notes"), {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "external_affiliation_delete",
    "Delete an affiliation with all its versions, including an ended or voided one. One still referenced by a role, note, contact or as the transfer target of another affiliation is refused: delete those first. Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404. The deletion is kept in the audit log.",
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
  server.tool(
    "external_affiliation_role_delete",
    "Delete a role of an affiliation with all its versions, including a retracted one; the role can then be recorded again. A role of another affiliation is not found. Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404. The deletion is kept in the audit log.",
    {
      affiliation_id: z.uuid().lowercase(),
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().positive().max(2147483647),
    },
    toolAnnotations.destructive,
    async ({ affiliation_id, id, expected_revision }) =>
      jsonResult(
        await apiRequest(path(affiliation_id, `roles/${segment(id)}`), {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
  server.tool(
    "external_affiliation_note_delete",
    "Delete a note on an affiliation with all its versions, including a retracted one. A note of another affiliation is not found. The note text is not kept in the audit. Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404. The deletion is kept in the audit log.",
    {
      affiliation_id: z.uuid().lowercase(),
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().positive().max(2147483647),
    },
    toolAnnotations.destructive,
    async ({ affiliation_id, id, expected_revision }) =>
      jsonResult(
        await apiRequest(path(affiliation_id, `notes/${segment(id)}`), {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
}
