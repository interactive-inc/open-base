import { leadConversionSchema } from "@/api/http/marketing/lead-conversion-input"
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
    "list_leads",
    "List leads: companies or people you may approach but have not confirmed yet, with how to reach them, where they came from, their status, and whether they refused calls, faxes or marketing email. Before saving a new lead, look for the same one by phone, email, organization_id and search. phone matches the whole phone or mobile number ignoring symbols, but not a number written with a country code against one without it; email matches the whole address ignoring case; fax matches a fax number the same way as phone; search matches a part of the company name, its reading or the person name. unassigned returns leads nobody is in charge of. ids returns those leads at once, for example the members of a campaign. organization_id and person_id return the leads that point at that confirmed organization or person. duplicate_of_id returns the leads merged into that one. Status converted means that business started, on converted_on. To read on, pass next_after as after; the history of one lead uses offset instead. Never call a lead that has call_refusal, never fax one that has fax_refusal, and never send marketing email after a marketing_email refusal or to an address with email_undeliverable_on. Reads record the lead IDs and revisions in the audit, never names, numbers, addresses or search words.",
    {
      id: z.uuid().lowercase().optional(),
      ids: z.array(z.uuid().lowercase()).min(1).optional(),
      search: z.string().trim().min(1).max(200).optional(),
      phone: z.string().trim().min(1).optional(),
      fax: z.string().trim().min(1).optional(),
      email: z.string().trim().min(1).optional(),
      organization_id: z.uuid().lowercase().optional(),
      person_id: z.uuid().lowercase().optional(),
      duplicate_of_id: z.uuid().lowercase().optional(),
      owner_employee_id: z.string().trim().min(1).optional(),
      unassigned: z.boolean().optional(),
      status: z.enum(["new", "working", "nurturing", "excluded", "converted"]).optional(),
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
    "save_lead",
    "Record or correct a lead only with explicit user intent. Expected revision 0 records it. Once marketing consent or refusal exists, use a new record for a new email address. Future consent cannot lift a refusal early. Send every field and null for what is unknown; a company name or a person name is required. company_name_kana and email_undeliverable_on may be omitted to keep the previous value: they are cleared by null, and by themselves when the company name or the email address changes. organization_id and person_id point at the external organization and person that you confirmed to be this one, never at one that only has the same name. Status: new (not approached), working, nurturing (wait for a better time), excluded (do not approach, with excluded_reason), converted (business started). excluded_reason refused needs call_refusal, fax_refusal or a marketing_email refusal; use nurturing for someone who only said not now. Any status can change to any other, except that only convert_lead makes a lead converted: send converted back unchanged to correct such a lead, or another status to undo it. To mark a duplicate, set status excluded, excluded_reason duplicate and duplicate_of_id to the lead you keep; that lead cannot itself be a duplicate, it must already hold the refusals of this one with the same or a later date, and leads merged into this one must be pointed elsewhere first. When someone asks not to be called, record call_refusal with the date, and fax_refusal when they ask not to be sent faxes; when they consent to or refuse marketing email, record marketing_email with the date and evidence. These are never removed and their dates never move back, and leaving out a recorded fax_refusal is refused. When mail to the address bounces, set email_undeliverable_on to that day, never later than today. After the lead is converted, record them on the contact of its person or organization with save_external_contact_point too. Use list_campaign_members with the precise email record and revision before campaign email. Put the prefecture or state in address.region and the town in address.city. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: leadInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(root, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
  server.tool(
    "convert_lead",
    "Start business with a lead, only with explicit user intent: create or reuse the external organization, person, affiliation, contacts and counterparty, open an opportunity unless it is null, and mark the lead converted. What the lead says is copied, including the reading of the company name, a refusal of calls or faxes, the consent to or refusal of marketing email and the day mail bounced, and so are the refusals and bounces of other leads with the same number or address. First look for the company with list_external_organizations and for the person with list_external_people, and pass the IDs that the user confirms; null uses the one the lead points at, or creates one from the name in the lead. corporate_number is only for a new organization, so leave it out when the lead already points at one or has no company name. If organizations with the same name or corporate number exist, nothing is written and a 409 organization_ambiguous returns organization_ids: show those to the user with list_external_organizations (pass them as ids), then send the chosen one as organization_id, or allow_similar_organization true if none of them is this company. Records that exist are used as they are, and a contact only gains the refusals, consents and bounce date it lacks. You need write permission for every kind of record to be created, and a 422 lead_unconvertible lists what does not fit those records: in both cases nothing is written. stage_id comes from list_opportunity_stages. Converting again after undoing it uses the same records but opens a new opportunity: send null if the earlier one goes on. If it fails halfway, retry with the same body and key: it continues, and nothing is created twice. A 409 lead_opportunity_recorded means that an earlier attempt opened the opportunity with other details: correct that one with save_opportunity (find it by lead_id) and send null.",
    {
      id: z.uuid().lowercase(),
      idempotency_key: z.uuid().lowercase(),
      conversion: leadConversionSchema,
    },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ id, idempotency_key, conversion }) =>
      jsonResult(
        await apiRequest(`${root}/${segment(id)}/conversion`, {
          method: "POST",
          json: conversion,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "delete_lead",
    "Delete a lead recorded by mistake with all its versions. A lead that refused calls or faxes or has a marketing email consent or refusal is kept so that nobody approaches it again: exclude it instead. A lead that another lead names as the one to keep, that is a member of a campaign, that an activity refers to, that has a file on it, or that the latest version of an opportunity or inquiry points at is refused too. Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404. The deletion is kept in the audit log without names or numbers.",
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
