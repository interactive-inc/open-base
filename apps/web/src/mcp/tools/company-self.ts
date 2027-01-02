import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { registerApiTool } from "@/mcp/lib/api-tool"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { intentNote } from "@/mcp/lib/intent-note"

/** 本人のCompany上の表示・連絡先・部下・所属と、受信箱の件数を扱う。 */
export function registerCompanySelfTools(server: McpServer) {
  registerApiTool(server, {
    name: "get_my_profile",
    description:
      "Read my Company person display and the versions update_my_profile must send back.",
    annotations: toolAnnotations.readOnly,
    input: {},
    request: () => ({ path: "/company/my-profile" }),
  })
  registerApiTool(server, {
    name: "update_my_profile",
    description: `Update my Company phone number at the versions read with get_my_profile. ${intentNote} Reuse idempotency_key when retrying; after a conflict read again.`,
    annotations: toolAnnotations.write,
    input: {
      idempotency_key: z.string().regex(/^\S{1,200}$/),
      phone: z.string().trim().min(1).max(64).nullable(),
      profile: z.strictObject({
        employeeId: z.string().regex(/^\S{1,128}$/),
        organizationRevision: z
          .number()
          .int()
          .nonnegative()
          .max(Number.MAX_SAFE_INTEGER - 1),
        personRevision: z
          .number()
          .int()
          .positive()
          .max(Number.MAX_SAFE_INTEGER - 1),
        effectiveOn: z.iso.date(),
      }),
      reason: z.string().trim().min(1).max(1500),
    },
    request: ({ idempotency_key, ...body }) => ({
      path: "/company/my-profile",
      method: "PUT",
      json: body,
      idempotencyKey: idempotency_key,
    }),
  })
  registerApiTool(server, {
    name: "list_my_direct_reports",
    description: "List the Company employees I currently manage directly.",
    annotations: toolAnnotations.readOnly,
    input: {},
    request: () => ({ path: "/company/my-direct-reports" }),
  })
  registerApiTool(server, {
    name: "list_my_organization_units",
    description: "List the Company organization units I currently belong to.",
    annotations: toolAnnotations.readOnly,
    input: {},
    request: () => ({ path: "/company/my-organization-units" }),
  })
  registerApiTool(server, {
    name: "get_inbox_counts",
    description:
      "Count applications awaiting my decision. Only applications is counted. Ignore legacy zero fields like expenses or shifts. For my work and notifications start with get_my_workday.",
    annotations: toolAnnotations.readOnly,
    input: {},
    request: () => ({ path: "/company/inbox/counts" }),
  })
  registerApiTool(server, {
    name: "get_features",
    description: "List which product features are available in this deployment.",
    annotations: toolAnnotations.readOnly,
    input: {},
    request: () => ({ path: "/company/features" }),
  })
}
