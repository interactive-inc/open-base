import { organizationInputSchema } from "@/api/http/external/organization-input"
import { organizationDepartmentInputSchema } from "@/api/http/external/organization-department-input"
import { organizationNoteInputSchema } from "@/api/http/external/organization-note-input"
import { organizationRelationInputSchema } from "@/api/http/external/organization-relation-input"
import { organizationRegistrationSchema } from "@/api/http/external/organization-registration.schema"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"

const root = "/external/organizations"
const path = (id: string, resource: string) => `${root}/${segment(id)}/${resource}`
const page = {
  id: z.uuid().lowercase().optional(),
  history: z.boolean().optional(),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}

/**
 * 社外の組織、部署の木、組織と部署へのメモ、組織どうしの関係。自社が把握した情報で、社内の組織図や判断資格とは別に
 * 持つ。名称や法人番号の一致で組織を統合しない。別のシステムの ID は外部リンクとして持ち、外部リンクの一致だけで組織を
 * 引き、登録する。
 */
export function registerOrganizationTools(server: McpServer) {
  server.tool(
    "list_external_organizations",
    "List external organizations (companies, agencies, associations outside your company) with name, its kana reading (name_kana), aliases, external links, optional corporate number, status, and what your company found out about them (website, region, industry, employee_count, capital_yen, established_year, representative_name, annual_revenue_yen, fiscal_year_end_month; null when unknown). These are not your company's own organization units. Search matches a part of the name, its reading or an alias, or the exact corporate number; set history with an ID to read every version. region and industry match the whole recorded text, min_employee_count, max_employee_count, min_annual_revenue_yen and max_annual_revenue_yen include both ends, and fiscal_year_end_month (1 to 12) finds those closing their books that month; organizations without the value are left out. To find whom to approach next, without_counterparty leaves out organizations that a counterparty refers to, active or not, and without_open_lead leaves out those with a new, working or nurturing lead; they need read permission for counterparties and for leads. An organization whose leads are all excluded or converted still comes back, so read list_leads with its organization_id for a refusal before approaching it. An organization leaves this list once an open lead refers to it and the rest move up, so next_offset would skip some: advance offset only by the organizations that stayed. Set link_kind and link_id together to find the organization whose latest version holds that external link (an ID in another system). ids returns those organizations at once, for example the ones activities refer to.",
    {
      ...page,
      ids: z.array(z.uuid().lowercase()).min(1).optional(),
      search: z.string().trim().min(1).max(200).optional(),
      region: z.string().trim().min(1).optional(),
      industry: z.string().trim().min(1).optional(),
      min_employee_count: z.number().int().min(0).optional(),
      max_employee_count: z.number().int().min(0).optional(),
      min_annual_revenue_yen: z.number().int().min(0).optional(),
      max_annual_revenue_yen: z.number().int().min(0).optional(),
      fiscal_year_end_month: z.number().int().min(1).max(12).optional(),
      without_counterparty: z.boolean().optional(),
      without_open_lead: z.boolean().optional(),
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
    "save_external_organization",
    "Register or correct an external organization only with explicit user intent. Expected revision 0 registers it. A corporate number must be 13 digits with a valid check digit and not belong to another organization. Links are kind and ID pairs naming the same organization in another system; no other organization may hold the same link. Omit links to keep the previous version's links, or send an empty list to remove them all. website (http or https), region (prefecture or state), industry, employee_count, capital_yen and annual_revenue_yen (whole yen, revenue of the latest fiscal year you know), established_year, representative_name (the person who represents the legal entity, as registered) and fiscal_year_end_month (1 to 12) are optional: omit one to keep the previous value, or send null to clear it. name_kana is the reading of the name: it is kept the same way, except that changing the name without sending name_kana clears it. Store nothing else about the representative or any other person here; register people as external people. Never merge organizations because their names match. verification says how this version was checked against its source: evidence (registry, document, self_reported, website, business_card or other) and checked_on, never after today. Send it only when a person actually checked this content; omit it otherwise. It is never carried over from the previous version, and null in a list means not checked. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: organizationInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(root, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
  server.tool(
    "register_external_organization",
    "Find or register an external organization by its external links only with explicit user intent. If exactly one organization's latest version holds any of the links, add the missing links and the given name and aliases as aliases, without changing its name, corporate number or status; nothing is added when nothing is missing. If none holds them, create one. If the links belong to different organizations, nothing is written and their IDs are returned so the user can decide. Names never match on their own. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), registration: organizationRegistrationSchema },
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
    "list_external_organization_departments",
    "List the departments of an external organization with all their periods: name and parent department per period (start date included, end date excluded), and how the department ended (closed or merged into another department). Search matches any period's name.",
    {
      organization_id: z.uuid().lowercase(),
      ...page,
      search: z.string().trim().min(1).max(200).optional(),
    },
    toolAnnotations.readOnly,
    async ({ organization_id, ...query }) =>
      jsonResult(await apiRequest(path(organization_id, "departments"), { query })),
  )
  server.tool(
    "save_external_organization_department",
    "Register or change a department of an external organization only with explicit user intent. Periods follow each other without gaps; a rename or a new parent starts a new period, and only the last period may stay open. Close or merge a department by ending its last period and setting ending. The parent and the merge target must be departments of the same organization; a child period must lie within its parent's periods, and the parent chain must never loop on any date. The organization never changes. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: organizationDepartmentInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(path(record.organization_id, "departments"), {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "get_external_organization_chart",
    "Show the department tree of an external organization on a date (today if omitted): each department that exists that day with that day's name and parent.",
    { organization_id: z.uuid().lowercase(), on: z.iso.date().optional() },
    toolAnnotations.readOnly,
    async ({ organization_id, on }) =>
      jsonResult(await apiRequest(path(organization_id, "chart"), { query: { on } })),
  )
  server.tool(
    "list_external_organization_notes",
    "Read notes on an external organization or one of its departments. Reading needs the note permission and records the note IDs and revisions you read in the audit, never the note text.",
    {
      organization_id: z.uuid().lowercase(),
      department_id: z.uuid().lowercase().optional(),
      ...page,
    },
    toolAnnotations.readOnly,
    async ({ organization_id, ...query }) =>
      jsonResult(await apiRequest(path(organization_id, "notes"), { query })),
  )
  server.tool(
    "save_external_organization_note",
    "Write, correct or retract a note on an external organization or its department only with explicit user intent. The subject never changes and a retracted note takes no further versions. Do not put personal numbers or sensitive personal data in notes. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: organizationNoteInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(path(record.organization_id, "notes"), {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "list_external_organization_relations",
    "List how external organizations relate to each other. In each record the from organization is a member of the association to (member_of), the parent company of to, which is a separate legal entity (parent_of), or a branch office of to, which is the same legal entity (branch_of). Set organization_id to get the relations of one organization on either side, and on (a date) to get only those in effect that day; without on, ended and future relations are listed too. A period includes starts_on and excludes ends_on; a null starts_on means the start is unknown, and a null ends_on means the relation continues. An organization may have several parents. Records hold organization IDs only: read the names with ids in list_external_organizations. Set history with an ID to read every version.",
    {
      ...page,
      organization_id: z.uuid().lowercase().optional(),
      kind: z.enum(["member_of", "parent_of", "branch_of"]).optional(),
      on: z.iso.date().optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(`${root}/relations`, { query })),
  )
  server.tool(
    "save_external_organization_relation",
    "Register or correct a relation between two external organizations only with explicit user intent. The from organization is a member of the association to (member_of), the parent company of to, which is a separate legal entity (parent_of), or a branch office of to, which is the same legal entity (branch_of). Note the opposite directions: a parent points at its subsidiary, a branch points at the organization that holds the corporate number. Expected revision 0 registers it. Send null for starts_on when the start is unknown; never guess it. To end a relation, save the next version with ends_on, the first day it no longer holds. The two organizations and the kind never change: delete a mistaken relation and register it again. Two relations of the same two organizations, direction and kind may not overlap in time. Use note only for the relation itself, such as the class of membership, never for people. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: organizationRelationInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(`${root}/relations`, {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "delete_external_organization",
    "Delete an organization outside your company with all versions, including an inactive one, together with their external links. An organization still referenced by a department, note, relation to another organization, affiliation, contact, counterparty, activity, screening, inquiry, privacy record, shareholder link, file or the latest version of a lead is refused: delete or re-point those first. Registering again with the same key afterwards creates a new organization. Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404.",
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
    "delete_external_organization_department",
    "Delete a department of an organization outside your company with all its versions. A department of another organization is not found. One still named as the parent or merge target in any version of another department, or referenced by a note, affiliation or contact, is refused. Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404.",
    {
      organization_id: z.uuid().lowercase(),
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().positive().max(2147483647),
    },
    toolAnnotations.destructive,
    async ({ organization_id, id, expected_revision }) =>
      jsonResult(
        await apiRequest(path(organization_id, `departments/${segment(id)}`), {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
  server.tool(
    "delete_external_organization_note",
    "Delete a note on an organization outside your company with all its versions, including a retracted one. A note of another organization is not found. The note text is not kept in the audit. Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404. The deletion is kept in the audit log.",
    {
      organization_id: z.uuid().lowercase(),
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().positive().max(2147483647),
    },
    toolAnnotations.destructive,
    async ({ organization_id, id, expected_revision }) =>
      jsonResult(
        await apiRequest(path(organization_id, `notes/${segment(id)}`), {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
  server.tool(
    "delete_external_organization_relation",
    "Delete a relation between two external organizations with all its versions. When a relation has only ended, save its ends_on instead of deleting it. Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404.",
    { id: z.uuid().lowercase(), expected_revision: z.number().int().positive().max(2147483647) },
    toolAnnotations.destructive,
    async ({ id, expected_revision }) =>
      jsonResult(
        await apiRequest(`${root}/relations/${segment(id)}`, {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
}
