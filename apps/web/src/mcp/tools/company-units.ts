import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { teamInputSchema } from "@/api/http/company/team-input.schema"
import { teamSettingsSchema } from "@/api/http/company/team-settings.schema"
import { registerApiTool } from "@/mcp/lib/api-tool"
import { intentNote } from "@/mcp/lib/intent-note"
import { segment } from "@/mcp/lib/segment"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"

const root = "/company/units"
const unitId = z.string().min(1).max(128)
const accountId = z.uuid().lowercase()

/** 会社の集まり。発令で一員が決まる部署と、持ち主が一員を決めるチームを、記録の置き場として扱う。 */
export function registerCompanyUnitTools(server: McpServer) {
  registerApiTool(server, {
    name: "company_units_list",
    description:
      "List departments and teams that records can be placed in, whether each restricts who may read its records, and my role in it. Undisclosed teams appear only to their members and organization managers.",
    annotations: toolAnnotations.readOnly,
    input: {},
    request: () => ({ path: root }),
  })
  registerApiTool(server, {
    name: "company_unit_show",
    description: "Read one department or team with its members and the version to update it from.",
    annotations: toolAnnotations.readOnly,
    input: { unit_id: unitId },
    request: ({ unit_id }) => ({ path: `${root}/${segment(unit_id)}` }),
  })
  registerApiTool(server, {
    name: "my_unit_access",
    description:
      "List the departments and teams I may place records in, and the default one for records without a chosen place.",
    annotations: toolAnnotations.readOnly,
    input: {},
    request: () => ({ path: "/company/my-unit-access" }),
  })
  registerApiTool(server, {
    name: "company_team_create",
    description: `Create a team whose members its owners choose, and become its owner. A private team limits its records to its members and the members of the units above it, up to the nearest private one. An undisclosed team is always private, stays hidden from everyone but its members and organization managers, and cannot be disclosed later. ${intentNote} Reuse idempotency_key when retrying.`,
    annotations: toolAnnotations.write,
    input: { idempotency_key: z.string().regex(/^\S{1,200}$/), team: teamInputSchema },
    request: ({ idempotency_key, team }) => ({
      path: root,
      method: "POST",
      json: team,
      idempotencyKey: idempotency_key,
    }),
  })
  registerApiTool(server, {
    name: "company_team_update",
    description: `Replace a team's name, purpose, parent, chart display and closed state at the version read with company_unit_show. Only its owners or organization managers may. ${intentNote} After a conflict read again.`,
    annotations: { ...toolAnnotations.write, idempotentHint: true },
    input: { unit_id: unitId, settings: teamSettingsSchema },
    request: ({ unit_id, settings }) => ({
      path: `${root}/${segment(unit_id)}`,
      method: "PUT",
      json: settings,
    }),
  })
  registerApiTool(server, {
    name: "company_unit_privacy_update",
    description: `Make a department or team private, or open it. Opening it lets everyone in the company read the records placed there unless a unit above is private. Owners may change their team; departments need organization management permission. ${intentNote}`,
    annotations: { ...toolAnnotations.write, idempotentHint: true },
    input: { unit_id: unitId, private: z.boolean() },
    request: ({ unit_id, ...body }) => ({
      path: `${root}/${segment(unit_id)}/privacy`,
      method: "PUT",
      json: body,
    }),
  })
  registerApiTool(server, {
    name: "company_team_member_save",
    description: `Add an account to a team, or change its role and whether its records go to this team by default. Owners decide the members; a member may change only their own default. ${intentNote}`,
    annotations: { ...toolAnnotations.write, idempotentHint: true },
    input: {
      unit_id: unitId,
      account_id: accountId,
      role: z.enum(["owner", "member"]),
      records_by_default: z.boolean(),
    },
    request: ({ unit_id, account_id, ...body }) => ({
      path: `${root}/${segment(unit_id)}/members/${segment(account_id)}`,
      method: "PUT",
      json: body,
    }),
  })
  registerApiTool(server, {
    name: "company_team_member_remove",
    description: `Remove an account from a team, or leave it myself. The last owner cannot be removed. ${intentNote}`,
    annotations: { ...toolAnnotations.destructive, idempotentHint: true },
    input: { unit_id: unitId, account_id: accountId },
    request: ({ unit_id, account_id }) => ({
      path: `${root}/${segment(unit_id)}/members/${segment(account_id)}`,
      method: "DELETE",
    }),
  })
}
