import { contactInputSchema } from "@/api/http/external/contact-input"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"

const root = "/external/contacts"

/**
 * 社外の連絡先。持ち主は人物、所属、組織、部署で、宣伝のメールの同意と拒否を日付と根拠とともに、電話とFAXを断られたことを
 * 日付と理由とともに、メールが届かなかったことを日付で持つ。
 */
export function registerContactTools(server: McpServer) {
  server.tool(
    "list_external_contact_points",
    "List contact points outside your company: one email address, phone number, fax number or postal address per record, owned by a person, an affiliation, an organization or a department, with a purpose, a validity period, marketing email consent and refusal, whether calls or faxes were refused, and the day mail to the address bounced (undeliverable_on). Find the person with list_external_people, then pass person_id and usable_on (YYYY-MM-DD) to include their own and their affiliations’ active contact points valid on that date. This uses latest records only and does not check consent, refusal or delivery. Omit usable_on and use affiliation_id to inspect former contacts. Filter by one owner (department_id needs organization_id). To find who an address or number belongs to, set value: it matches the whole email address, phone or fax number, ignoring case and the symbols in numbers; a number written with a country code does not match the same number without one, so try both. search matches a part of the address or number as written. Reads record the contact IDs and revisions in the audit, never addresses, numbers or search words.",
    {
      id: z.uuid().lowercase().optional(),
      search: z.string().trim().min(1).max(200).optional(),
      value: z.string().trim().min(1).max(254).optional(),
      usable_on: z.iso.date().optional(),
      person_id: z.uuid().lowercase().optional(),
      affiliation_id: z.uuid().lowercase().optional(),
      organization_id: z.uuid().lowercase().optional(),
      department_id: z.uuid().lowercase().optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(root, { query })),
  )
  server.tool(
    "save_external_contact_point",
    "Record or correct a contact point only with explicit user intent. Expected revision 0 records it. Once marketing consent or refusal exists, use a new record for a new email address. Future consent cannot lift a refusal early. The owner and the channel type never change. Marketing email consent and refusal are kept for email only: record the date and evidence, never remove a recorded consent or refusal or move its date back, and record a new consent after a refusal with a later date. A refusal on or after the latest consent forbids marketing email. When someone asks not to be called, record call_refusal on the phone number with the date and what they said; it is never removed, its date never moves back, and leaving it out of a later version is refused. When someone asks not to be sent faxes, record fax_refusal on the fax number under the same rules. Never call or fax a number that has one: look the number up with value first, because another record with the same number, even a voided one, can hold the refusal. When mail to an address bounces, set undeliverable_on on the email contact to that day, never later than today; marketing email then skips the address. Omit it to keep the recorded day, send null once mail arrives again, and it is dropped by itself when you correct the address. Put the prefecture or state in region and the town in city, and the rest in lines. Never merge people because addresses match. Void a mistaken contact instead of deleting it. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: contactInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(root, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
  server.tool(
    "delete_external_contact_point",
    "Delete a contact with all its versions, including a voided one. A contact that ever recorded a marketing email consent or refusal, or a call or fax refusal, is refused to keep that record; void it instead. A contact referenced by an invoice or inquiry is refused too. Addresses and numbers are not kept in the audit. Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404. The deletion is kept in the audit log.",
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
}
