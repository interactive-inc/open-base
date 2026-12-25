import { leadInputSchema } from "@/api/http/marketing/lead-input"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"

const root = "/marketing/leads"

/** リード。まだ取引の話になっていない相手と、連絡の手段、状態、断られた記録を持つ。 */
export function registerLeadTools(server: McpServer) {
  server.tool(
    "lead_records",
    "List leads: companies or people you may approach but have not confirmed yet, with how to reach them, where they came from, their status, and whether they refused calls or marketing email. Before saving a new lead, look for the same one by phone, email, organization_id and search. phone matches the whole phone or mobile number ignoring symbols, but not a number written with a country code against one without it; email matches the whole address ignoring case; search matches a part of the company or person name. unassigned returns leads nobody is in charge of. ids returns those leads at once, for example the members of a campaign. organization_id and person_id return the leads that point at that confirmed organization or person. duplicate_of_id returns the leads merged into that one. To read on, pass next_after as after; the history of one lead uses offset instead. Never call a lead that has call_refusal, and never send marketing email after a marketing_email refusal. Reads record the lead IDs and revisions in the audit, never names, numbers, addresses or search words.",
    {
      id: z.uuid().lowercase().optional(),
      ids: z.array(z.uuid().lowercase()).min(1).optional(),
      search: z.string().trim().min(1).max(200).optional(),
      phone: z.string().trim().min(1).optional(),
      email: z.string().trim().min(1).optional(),
      organization_id: z.uuid().lowercase().optional(),
      person_id: z.uuid().lowercase().optional(),
      duplicate_of_id: z.uuid().lowercase().optional(),
      owner_employee_id: z.string().trim().min(1).optional(),
      unassigned: z.boolean().optional(),
      status: z.enum(["new", "working", "nurturing", "excluded"]).optional(),
      source: z.string().trim().min(1).optional(),
      region: z.string().trim().min(1).optional(),
      industry: z.string().trim().min(1).optional(),
      min_employee_count: z.number().int().min(0).optional(),
      max_employee_count: z.number().int().min(0).optional(),
      acquired_from: z.iso.date().optional(),
      acquired_until: z.iso.date().optional(),
      history: z.boolean().optional(),
      after: z.uuid().lowercase().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async ({ ids, ...query }) => {
      const search = new URLSearchParams(ids?.map((id) => ["ids", id]))
      return jsonResult(await apiRequest(`${root}?${search.toString()}`, { query }))
    },
  )
  server.tool(
    "lead_save",
    "Record or correct a lead only with explicit user intent. Expected revision 0 records it. Send every field and null for what is unknown; a company name or a person name is required. organization_id and person_id point at the external organization and person that you confirmed to be this one, never at one that only has the same name. Status: new (not approached), working, nurturing (wait for a better time), excluded (do not approach, with excluded_reason). excluded_reason refused needs call_refusal or a marketing_email refusal; use nurturing for someone who only said not now. Any status can change to any other. To mark a duplicate, set status excluded, excluded_reason duplicate and duplicate_of_id to the lead you keep; that lead cannot itself be a duplicate, it must already hold the refusals of this one with the same or a later date, and leads merged into this one must be pointed elsewhere first. When someone asks not to be called, record call_refusal with the date; when they consent to or refuse marketing email, record marketing_email with the date and evidence. These are never removed and their dates never move back. Put the prefecture or state in address.region and the town in address.city. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: leadInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(root, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
  server.tool(
    "lead_delete",
    "Delete a lead recorded by mistake with all its versions. A lead that refused calls or has a marketing email consent or refusal is kept so that nobody approaches it again: exclude it instead. A lead that another lead names as the one to keep, that is a member of a campaign, that an activity refers to, or that the latest version of an opportunity or inquiry points at is refused too. Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404. The deletion is kept in the audit log without names or numbers.",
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
