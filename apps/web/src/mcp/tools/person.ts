import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { jsonResult, readOnly, segment, write } from "@/mcp/lib/api-tool"
import { apiRequest } from "@/mcp/lib/api-client"
import {
  personCommandSchema,
  personNoteCommandSchema,
} from "@open-base/core/external/person/domain/person-command"

const root = "/external/people"
const page = {
  id: z.uuid().optional(),
  history: z.boolean().optional(),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}

/** 社外の人物と人物へのメモ。個人情報として扱い、同名でも統合せず、社内の人とも自動で結び付けない。 */
export function registerPersonTools(server: McpServer) {
  server.tool(
    "external_person_records",
    "List people outside your company with name, optional kana reading and status. Search matches the name or the reading. Reads record the person IDs and revisions in the audit, never names or search words. Set history with an ID to read every version.",
    { ...page, search: z.string().trim().min(1).max(200).optional() },
    readOnly,
    async (query) => jsonResult(await apiRequest(root, { query })),
  )
  server.tool(
    "external_person_save",
    "Register or correct a person outside your company only with explicit user intent. Expected revision 0 registers them. Never merge people because names or email addresses match, and never link them to employees automatically. Retry with the same body and key.",
    { idempotency_key: z.uuid(), record: personCommandSchema },
    { ...write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(root, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
  server.tool(
    "external_person_note_records",
    "Read notes on a person outside your company. Notes are personal data: reading needs the note permission and records the note IDs and revisions you read in the audit, never the note text.",
    { person_id: z.uuid(), ...page },
    readOnly,
    async ({ person_id, ...query }) =>
      jsonResult(await apiRequest(`${root}/${segment(person_id)}/notes`, { query })),
  )
  server.tool(
    "external_person_note_save",
    "Write, correct or retract a note on a person outside your company only with explicit user intent. The person never changes and a retracted note takes no further versions. Do not put personal numbers or sensitive personal data in notes. Retry with the same body and key.",
    { idempotency_key: z.uuid(), record: personNoteCommandSchema },
    { ...write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(`${root}/${segment(record.person_id)}/notes`, {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
}
