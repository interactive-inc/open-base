import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { registerApiTool } from "@/mcp/lib/api-tool"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { segment } from "@/mcp/lib/segment"
import { intentNote } from "@/mcp/lib/intent-note"
import { outputPath } from "@/mcp/lib/output-path"
import { stepUpNote } from "@/mcp/lib/step-up-note"
import { stepUpToken } from "@/mcp/lib/step-up-token"
import { attachmentPreservationInputSchema } from "@/api/http/system/attachment-preservation-input"

const attachmentId = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/)
  .describe("Attachment ID")

/** 添付の取り出し、未紐づけ添付の削除、保全（削除停止）とその解除を扱う。 */
export function registerAttachmentTools(server: McpServer) {
  registerApiTool(server, {
    name: "attachments_download",
    description:
      "Download one of my own attachments that is not yet linked to a record to a local file. The content is not returned in the conversation.",
    annotations: toolAnnotations.readOnly,
    input: { attachment_id: attachmentId, output_path: outputPath },
    request: ({ attachment_id, output_path }) => ({
      path: `/system/attachments/${segment(attachment_id)}`,
      outputPath: output_path,
    }),
  })
  registerApiTool(server, {
    name: "attachments_purge_unlinked",
    description: `Physically delete attachments that stayed unlinked past the retention period, up to 100 at a time. If some cannot be deleted, the rest are still deleted and the 503 error gives purged_count and failed_attachment_ids; the next call retries them. Cannot be undone. Requires system:admin. ${intentNote}`,
    annotations: toolAnnotations.destructive,
    input: {},
    request: () => ({ path: "/system/attachments/purge-unlinked", method: "POST" }),
  })
  registerApiTool(server, {
    name: "attachment_preservations_list",
    description:
      "List holds and retentions placed on an attachment and their releases. Requires system:admin.",
    annotations: toolAnnotations.readOnly,
    input: {
      attachment_id: attachmentId,
      cursor: z.uuid().lowercase().optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    request: ({ attachment_id, ...query }) => ({
      path: `/system/attachments/${segment(attachment_id)}/preservations`,
      query,
    }),
  })
  registerApiTool(server, {
    name: "attachment_preservations_create",
    description: `Place a hold or a retention on an attachment whose content matches sha256, so it is not deleted. Requires system:admin. ${intentNote} ${stepUpNote}`,
    annotations: toolAnnotations.write,
    input: {
      attachment_id: attachmentId,
      preservation: attachmentPreservationInputSchema,
      step_up_token: stepUpToken,
    },
    request: ({ attachment_id, preservation, step_up_token }) => ({
      path: `/system/attachments/${segment(attachment_id)}/preservations`,
      method: "POST",
      json: preservation,
      stepUpToken: step_up_token,
    }),
  })
  registerApiTool(server, {
    name: "attachment_preservations_release",
    description: `Release one hold or retention of an attachment. Requires system:admin. ${intentNote} ${stepUpNote}`,
    annotations: toolAnnotations.destructive,
    input: {
      attachment_id: attachmentId,
      preservation_id: z.uuid().lowercase(),
      operationId: z.uuid().lowercase().describe("New UUID; reuse it when retrying"),
      expectedRevision: z.literal(1),
      reason: z.string().trim().min(1).max(1000),
      step_up_token: stepUpToken,
    },
    request: ({ attachment_id, preservation_id, step_up_token, ...body }) => ({
      path: `/system/attachments/${segment(attachment_id)}/preservations/${segment(preservation_id)}/release`,
      method: "POST",
      json: body,
      stepUpToken: step_up_token,
    }),
  })
}
