import { organizationInputSchema } from "@/api/http/external/organization-input"
import { organizationDepartmentInputSchema } from "@/api/http/external/organization-department-input"
import { organizationNoteInputSchema } from "@/api/http/external/organization-note-input"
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
 * 社外の組織、部署の木、組織と部署へのメモ。自社が把握した情報で、社内の組織図や判断資格とは別に持つ。名称や
 * 法人番号の一致で組織を統合しない。別のシステムの ID は外部リンクとして持ち、外部リンクの一致だけで組織を引き、登録する。
 */
export function registerOrganizationTools(server: McpServer) {
  server.tool(
    "external_organization_records",
    "List external organizations (companies, agencies, associations outside your company) with name, aliases, external links, optional corporate number, status, and what your company found out about them (website, region, industry, employee_count, capital_yen, established_year; absent or null when unknown). These are not your company's own organization units. Search matches the name, an alias or the exact corporate number; set history with an ID to read every version. Set link_kind and link_id together to find the organization whose latest version holds that external link (an ID in another system). ids returns those organizations at once, for example the ones activities refer to.",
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
    "external_organization_save",
    "Register or correct an external organization only with explicit user intent. Expected revision 0 registers it. A corporate number must be 13 digits with a valid check digit and not belong to another organization. Links are kind and ID pairs naming the same organization in another system; no other organization may hold the same link. Omit links to keep the previous version's links, or send an empty list to remove them all. website (http or https), region (prefecture or state), industry, employee_count, capital_yen (whole yen) and established_year are optional: omit one to keep the previous value, or send null to clear it. Never store a representative or any other person here; register people as external people. Never merge organizations because their names match. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: organizationInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(root, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
  server.tool(
    "external_organization_register",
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
    "external_organization_department_records",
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
    "external_organization_department_save",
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
    "external_organization_chart",
    "Show the department tree of an external organization on a date (today if omitted): each department that exists that day with that day's name and parent.",
    { organization_id: z.uuid().lowercase(), on: z.iso.date().optional() },
    toolAnnotations.readOnly,
    async ({ organization_id, on }) =>
      jsonResult(await apiRequest(path(organization_id, "chart"), { query: { on } })),
  )
  server.tool(
    "external_organization_note_records",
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
    "external_organization_note_save",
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
    "external_organization_delete",
    "Delete an organization outside your company with all versions, including an inactive one, together with their external links. An organization still referenced by a department, note, affiliation, contact, counterparty, inquiry, privacy provision or shareholder link is refused: delete or re-point those first. Registering again with the same key afterwards creates a new organization. Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404.",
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
    "external_organization_department_delete",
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
    "external_organization_note_delete",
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
}
