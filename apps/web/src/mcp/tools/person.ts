import { personInputSchema } from "@/api/http/external/person-input"
import { personNoteInputSchema } from "@/api/http/external/person-note-input"
import { personRegistrationSchema } from "@/api/http/external/person-registration.schema"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"

const root = "/external/people"
const page = {
  id: z.uuid().lowercase().optional(),
  history: z.boolean().optional(),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}

/**
 * 社外の人物と人物へのメモ。個人情報として扱い、同名でも統合せず、社内の人とも自動で結び付けない。別のシステムの ID は
 * 外部リンクとして持ち、外部リンクの一致だけで人物を引き、登録する。
 */
export function registerPersonTools(server: McpServer) {
  server.tool(
    "list_external_people",
    "List people outside your company with name, optional kana reading, aliases, external links and status. Search matches the name, the reading or an alias. Set link_kind and link_id together to find the person whose latest version holds that external link (an ID in another system; email IDs match case-insensitively). ids returns those people at once, for example the members of a campaign. Reads record the person IDs and revisions in the audit, never names, search words or links. Set history with an ID to read every version.",
    {
      ...page,
      ids: z.array(z.uuid().lowercase()).min(1).optional(),
      search: z.string().trim().min(1).max(200).optional(),
      link_kind: z
        .string()
        .max(100)
        .regex(/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/, "invalid link kind")
        .optional(),
      link_id: z.string().trim().min(1).max(500).optional(),
    },
    toolAnnotations.readOnly,
    async ({ ids, ...query }) => {
      const search = new URLSearchParams(ids?.map((id) => ["ids", id]))
      return jsonResult(await apiRequest(`${root}?${search.toString()}`, { query }))
    },
  )
  server.tool(
    "save_external_person",
    "Register or correct a person outside your company only with explicit user intent. Expected revision 0 registers them. Links are kind and ID pairs naming the same person in another system; no other person may hold the same link. Omit aliases or links to keep the previous version's values, or send an empty list to remove them all. When a former external email becomes internal, first use list_external_people with link_kind=email and link_id. Keep the person ID and resubmit the latest record with only that link removed. Never merge people because names or email addresses match, and never link them to employees automatically. verification says how this version was checked against its source: evidence (registry, document, self_reported, website, business_card or other) and checked_on, never after today. Send it only when a person actually checked this content; omit it otherwise. It is never carried over from the previous version, and null in a list means not checked. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: personInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(root, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
  server.tool(
    "register_external_person",
    "Find or register a person outside your company by external links only with explicit user intent. If exactly one person's latest version holds any of the links, add the missing links and the given name and aliases as aliases, without changing their name, reading or status; nothing is added when nothing is missing. If none holds them, create one. If the links belong to different people, nothing is written and their IDs are returned so the user can decide. An email address matches only when sent as a link of kind email; names never match on their own. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), registration: personRegistrationSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, registration }) =>
      jsonResult(
        await apiRequest(`${root}/registrations`, {
          method: "POST",
          json: registration,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "list_external_person_notes",
    "Read notes on a person outside your company. Notes are personal data: reading needs the note permission and records the note IDs and revisions you read in the audit, never the note text.",
    { person_id: z.uuid().lowercase(), ...page },
    toolAnnotations.readOnly,
    async ({ person_id, ...query }) =>
      jsonResult(await apiRequest(`${root}/${segment(person_id)}/notes`, { query })),
  )
  server.tool(
    "save_external_person_note",
    "Write, correct or retract a note on a person outside your company only with explicit user intent. The person never changes and a retracted note takes no further versions. Do not put personal numbers or sensitive personal data in notes. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: personNoteInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(`${root}/${segment(record.person_id)}/notes`, {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "delete_external_person",
    "Delete a person outside your company with all versions, including an inactive one, together with their external links. A person still referenced by a note, affiliation, contact, counterparty, inquiry, privacy request or provision, shareholder link, activity, campaign member list, file, any version of an opportunity or quotation, or the latest version of a lead is refused: delete or re-point those first. Registering again with the same key afterwards creates a new person. Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404. The deletion is kept in the audit log.",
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
    "delete_external_person_note",
    "Delete a note on a person outside your company with all its versions, including a retracted one. A note of another person is not found. The note text is not kept in the audit. Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404. The deletion is kept in the audit log.",
    {
      person_id: z.uuid().lowercase(),
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().positive().max(2147483647),
    },
    toolAnnotations.destructive,
    async ({ person_id, id, expected_revision }) =>
      jsonResult(
        await apiRequest(`${root}/${segment(person_id)}/notes/${segment(id)}`, {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
}
