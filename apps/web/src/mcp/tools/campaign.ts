import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { campaignInputSchema } from "@/api/http/marketing/campaign-input"
import { campaignMemberAdditionSchema } from "@/api/http/marketing/campaign-member-addition"
import { campaignMemberInputSchema } from "@/api/http/marketing/campaign-member-input"
import { apiRequest } from "@/mcp/lib/api-request"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"

const root = "/marketing/campaigns"

const member = {
  type: z.enum(["lead", "person"]),
  id: z.uuid().lowercase(),
}

/** キャンペーン。電話、メール、催しなどの声掛けの企画と、声を掛ける相手の名簿。相手へ連絡することはしない。 */
export function registerCampaignTools(server: McpServer) {
  server.tool(
    "list_campaigns",
    "List campaigns: planned or running efforts to approach many leads or people by call, email, fax, post (letters), event or web. parent_id returns the campaigns placed directly under that one. starts_from and starts_until skip campaigns without a start day. search matches a part of the name.",
    {
      id: z.uuid().lowercase().optional(),
      search: z.string().trim().min(1).max(200).optional(),
      status: z.enum(["planned", "active", "finished", "cancelled"]).optional(),
      channel: z.enum(["call", "email", "fax", "post", "event", "web", "other"]).optional(),
      owner_employee_id: z.string().trim().min(1).optional(),
      parent_id: z.uuid().lowercase().optional(),
      starts_from: z.iso.date().optional(),
      starts_until: z.iso.date().optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(root, { query })),
  )
  server.tool(
    "save_campaign",
    "Record or correct a campaign only with explicit user intent. It does not contact anyone. Expected revision 0 records it. Send every field and null for what is unknown. Any status can change to any other. Set parent_id to group campaigns, for example monthly ones under a yearly one; a campaign cannot be placed under itself or under one of its descendants. The owner must be an active employee when you set or change it. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: campaignInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(root, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
  server.tool(
    "delete_campaign",
    "Delete a campaign with its member list and all its versions; the leads and people on the list are kept. One that has campaigns under it, that an activity refers to, that has a file on it, or that the latest version of an opportunity points at is refused: move those first. To keep one that did not take place, save it as cancelled instead. Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404.",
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
    "get_campaign_summary",
    "Count the members of up to 100 campaigns: total, pending, working, done and responded. Each campaign includes the members of every campaign under it, at any depth; someone listed in two of them counts twice. opportunities counts the deals these campaigns brought, now open, won or lost, with the sum of their expected amounts in yen; they are the same deals list_opportunities returns for that campaign_id. It is null when you cannot read opportunities.",
    { campaign_ids: z.array(z.uuid().lowercase()).min(1).max(100) },
    toolAnnotations.readOnly,
    async ({ campaign_ids }) => {
      const search = new URLSearchParams(campaign_ids.map((id) => ["campaign_id", id]))
      return jsonResult(await apiRequest(`${root}/summaries?${search.toString()}`))
    },
  )
  server.tool(
    "list_campaign_members",
    "List the members of one campaign, or the campaigns one lead or person is a member of. Only types and IDs are returned: read their names with list_leads or list_external_people, passing the IDs as ids. Never contact a member whose is_reachable is false: they are excluded or inactive, are a lead that business started with, or refused this campaign's means of contact, possibly after they were added; for an email campaign, mail to them bounced. In the ordinary list refusals count for every lead, or every contact, that has the same number or address, but not between leads and contacts: before you call, look up the number you will dial with phone in list_leads and value in list_external_contact_points, and do not call when any of them has call_refusal; before you send a fax, look the number up with fax in list_leads and value in list_external_contact_points the same way for fax_refusal. is_reachable alone never establishes email consent. Use list_leads for a lead or list_external_contact_points for the person or their active affiliation. Immediately before sending, give campaign_id, member, email_record_id (the lead or contact ID) and email_revision from a fresh read. Require email_basis for that exact revision. If email_block is set, do not send. Check campaign dates and member status, refresh unavailable records, or review consent and delivery history as indicated. The check requires access to leads, contacts, people, organizations and affiliations. It compares both ledgers and never sends email. Pass status pending to find whom to approach next. Save each of them that you handled, or must not contact, as done and read that list again from offset 0: saved members leave it, so next_offset would skip some.",
    {
      campaign_id: z.uuid().lowercase().optional(),
      member: z.strictObject(member).optional(),
      email_record_id: z.uuid().lowercase().optional(),
      email_revision: z.number().int().positive().optional(),
      status: z.enum(["pending", "working", "done"]).optional(),
      assignee_employee_id: z
        .string()
        .regex(/^\S{1,128}$/)
        .optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async ({ member: listed, ...query }) =>
      jsonResult(
        await apiRequest(`${root}/members`, {
          query: { ...query, member: listed && `${listed.type}:${listed.id}` },
        }),
      ),
  )
  server.tool(
    "add_campaign_members",
    "Add leads or people to a campaign, any number at once, only with explicit user intent. It does not contact anyone. Send either members (types and IDs) or leads (conditions as in list_leads; every matching lead is added, and all leads when no condition is given, so check the matches with list_leads first). Excluded and converted leads and inactive people are skipped (add the person of a converted lead instead), and so are those who refused calls for a call campaign, faxes for a fax campaign, or marketing email for an email campaign, or whose mail bounced for an email campaign; the response only counts them. People already listed are left as they are, so sending the same request again adds nobody. New members start as pending with the given assignee. Returns added, already_members and skipped.",
    { idempotency_key: z.uuid().lowercase(), addition: campaignMemberAdditionSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, addition }) =>
      jsonResult(
        await apiRequest(`${root}/members/additions`, {
          method: "POST",
          json: addition,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "save_campaign_member",
    "Change one member of a campaign only with explicit user intent. A change replaces every field and the previous content is not kept, so read the member first and send all fields back with your change; after a 409 read again. status: pending (not approached yet), working (someone is on it now), done. responded_on is the day they responded, or null. Setting working before you call tells others not to call the same member: when two people do so at once, one of them gets a 409. Record the call itself with save_sales_activity. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: campaignMemberInputSchema },
    { ...toolAnnotations.destructive, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(`${root}/members`, {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "remove_campaign_member",
    "Take one member off a campaign. The lead or person is kept. Adding by the same conditions later puts them back, so to stop approaching someone save them as done instead. Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404.",
    {
      campaign_id: z.uuid().lowercase(),
      ...member,
      expected_revision: z.number().int().positive().max(2147483647),
    },
    toolAnnotations.destructive,
    async ({ campaign_id, type, id, expected_revision }) =>
      jsonResult(
        await apiRequest(
          `${root}/${segment(campaign_id)}/members/${segment(type)}/${segment(id)}`,
          { method: "DELETE", query: { expected_revision } },
        ),
      ),
  )
}
