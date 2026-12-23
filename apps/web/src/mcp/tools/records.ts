import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { registerApiTool } from "@/mcp/lib/api-tool"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { segment } from "@/mcp/lib/segment"
import { positiveIntText } from "@/lib/positive-int-text"
import { intentNote } from "@/mcp/lib/intent-note"

/** 個人情報の消去の申請と実行、案件の版の閲覧を扱う。 */
export function registerRecordTools(server: McpServer) {
  registerApiTool(server, {
    name: "personal_data_erasure_requests_create",
    description: `Request erasure of an attachment or of an employee's personal data through an approval template. The erasure runs only after a person approves it in the browser. Requires personal_data:erase or system:admin. ${intentNote}`,
    annotations: toolAnnotations.write,
    input: {
      request_id: z.uuid().lowercase().describe("New UUID; reuse it when retrying"),
      template_code: z.string().trim().min(1).max(100),
      reason: z.string().trim().min(1).max(1_000),
      target: z.discriminatedUnion("kind", [
        z.strictObject({ kind: z.literal("attachment"), attachment_id: z.string().min(1).max(64) }),
        z.strictObject({
          kind: z.literal("employee"),
          employee_code: z.string().trim().min(1).max(64),
        }),
      ]),
    },
    request: (body) => ({
      path: "/company/personal-data-erasure-requests",
      method: "POST",
      json: body,
    }),
  })
  registerApiTool(server, {
    name: "personal_data_erasure_execute",
    description: `Execute the erasure of an approved erasure request. Cannot be undone. Requires personal_data:erase or system:admin. ${intentNote}`,
    annotations: toolAnnotations.destructive,
    input: { application_id: positiveIntText.describe("Approved erasure request number") },
    request: ({ application_id }) => ({
      path: `/company/personal-data-erasure-requests/${segment(application_id)}/execute`,
      method: "POST",
    }),
  })
  registerApiTool(server, {
    name: "proposal_versions_show",
    description:
      "Read one version of a System case proposal. Cases of other contexts are disclosed by their owners.",
    annotations: toolAnnotations.readOnly,
    input: {
      number: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
      version: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    },
    request: ({ number, version }) => ({
      path: `/system/proposals/${segment(number)}/versions/${segment(version)}`,
    }),
  })
}
