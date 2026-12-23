import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { registerApiTool } from "@/mcp/lib/api-tool"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { segment } from "@/mcp/lib/segment"
import { intentNote } from "@/mcp/lib/intent-note"
import { stepUpNote } from "@/mcp/lib/step-up-note"
import { stepUpToken } from "@/mcp/lib/step-up-token"

/** 外部接続の定義を扱う。secretは扱わない。 */
export function registerConnectorTools(server: McpServer) {
  registerApiTool(server, {
    name: "connectors_list",
    description:
      "List connector definitions. Secrets are never stored here. Requires integration:read.",
    annotations: toolAnnotations.readOnly,
    input: {},
    request: () => ({ path: "/system/connectors" }),
  })
  registerApiTool(server, {
    name: "connectors_create",
    description: `Define a connector without secrets. Requires integration:write. ${intentNote} ${stepUpNote}`,
    annotations: toolAnnotations.write,
    input: {
      id: z.uuid().lowercase(),
      key: z.string().regex(/^[a-z][a-z0-9_-]{0,62}$/),
      name: z.string().trim().min(1).max(200),
      direction: z.enum(["inbound", "outbound", "bidirectional"]),
      transport: z.enum(["api", "file", "webhook"]),
      step_up_token: stepUpToken,
    },
    request: ({ step_up_token, ...body }) => ({
      path: "/system/connectors",
      method: "POST",
      json: body,
      stepUpToken: step_up_token,
    }),
  })
  registerApiTool(server, {
    name: "connectors_update",
    description: `Rename, disable or re-enable a connector at the revision you read. Requires integration:write. ${intentNote} ${stepUpNote}`,
    annotations: toolAnnotations.write,
    input: {
      connector_id: z.uuid().lowercase(),
      name: z.string().trim().min(1).max(200),
      status: z.enum(["active", "disabled"]),
      expected_revision: z.number().int().min(1),
      reason: z.string().trim().min(1).max(200),
      step_up_token: stepUpToken,
    },
    request: ({ connector_id, step_up_token, ...body }) => ({
      path: `/system/connectors/${segment(connector_id)}`,
      method: "PATCH",
      json: body,
      stepUpToken: step_up_token,
    }),
  })
}
