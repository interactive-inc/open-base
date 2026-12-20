import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { jsonResult, readOnly, segment, write } from "@/mcp/lib/api-tool"
import { apiRequest } from "@/mcp/lib/api-client"
import {
  departmentCommandSchema,
  organizationNoteCommandSchema,
  organizationCommandSchema,
} from "@open-base/core/external/organization/domain/organization-command"

const root = "/external/organizations"
const path = (id: string, resource: string) => `${root}/${segment(id)}/${resource}`
const page = {
  id: z.uuid().optional(),
  history: z.boolean().optional(),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}

/**
 * 社外の組織、部署の木、組織と部署へのメモ。自社が把握した情報で、社内の組織図や判断資格とは別に持つ。名称や
 * 法人番号の一致で組織を統合しない。
 */
export function registerOrganizationTools(server: McpServer) {
  server.tool(
    "external_organization_records",
    "List external organizations (companies, agencies, associations outside your company) with name, aliases, optional corporate number and status. These are not your company's own organization units. Search matches the name, an alias or the exact corporate number; set history with an ID to read every version.",
    { ...page, search: z.string().trim().min(1).max(200).optional() },
    readOnly,
    async (query) => jsonResult(await apiRequest(root, { query })),
  )
  server.tool(
    "external_organization_save",
    "Register or correct an external organization only with explicit user intent. Expected revision 0 registers it. A corporate number must be 13 digits with a valid check digit and not belong to another organization. Never merge organizations because their names match. Retry with the same body and key.",
    { idempotency_key: z.uuid(), record: organizationCommandSchema },
    { ...write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(root, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
  server.tool(
    "external_organization_department_records",
    "List the departments of an external organization with all their periods: name and parent department per period (start date included, end date excluded), and how the department ended (closed or merged into another department). Search matches any period's name.",
    { organization_id: z.uuid(), ...page, search: z.string().trim().min(1).max(200).optional() },
    readOnly,
    async ({ organization_id, ...query }) =>
      jsonResult(await apiRequest(path(organization_id, "departments"), { query })),
  )
  server.tool(
    "external_organization_department_save",
    "Register or change a department of an external organization only with explicit user intent. Periods follow each other without gaps; a rename or a new parent starts a new period, and only the last period may stay open. Close or merge a department by ending its last period and setting ending. The parent and the merge target must be departments of the same organization; a child period must lie within its parent's periods, and the parent chain must never loop on any date. The organization never changes. Retry with the same body and key.",
    { idempotency_key: z.uuid(), record: departmentCommandSchema },
    { ...write, idempotentHint: true },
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
    { organization_id: z.uuid(), on: z.iso.date().optional() },
    readOnly,
    async ({ organization_id, on }) =>
      jsonResult(await apiRequest(path(organization_id, "chart"), { query: { on } })),
  )
  server.tool(
    "external_organization_note_records",
    "Read notes on an external organization or one of its departments. Reading needs the note permission and records the note IDs and revisions you read in the audit, never the note text.",
    { organization_id: z.uuid(), department_id: z.uuid().optional(), ...page },
    readOnly,
    async ({ organization_id, ...query }) =>
      jsonResult(await apiRequest(path(organization_id, "notes"), { query })),
  )
  server.tool(
    "external_organization_note_save",
    "Write, correct or retract a note on an external organization or its department only with explicit user intent. The subject never changes and a retracted note takes no further versions. Do not put personal numbers or sensitive personal data in notes. Retry with the same body and key.",
    { idempotency_key: z.uuid(), record: organizationNoteCommandSchema },
    { ...write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(path(record.organization_id, "notes"), {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
}
