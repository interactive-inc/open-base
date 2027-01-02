import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { registerApiTool } from "@/mcp/lib/api-tool"
import { apiUrl } from "@/mcp/lib/api-url"
import { currentClient } from "@/mcp/lib/current-client"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { segment } from "@/mcp/lib/segment"
import { intentNote } from "@/mcp/lib/intent-note"
import { jsonResult } from "@/mcp/lib/json-result"
import { outputPath } from "@/mcp/lib/output-path"
import { stepUpNote } from "@/mcp/lib/step-up-note"
import { stepUpToken } from "@/mcp/lib/step-up-token"
import { attachmentPreservationInputSchema } from "@/api/http/system/attachment-preservation-input"

const attachmentId = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/)
  .describe("Attachment ID")

/** 結んだ原本と証憑を取り出せる記録と、その道。 */
const linkedRecords = {
  recruitment_application: { path: "/talent/recruitments/applications", attachments: "documents" },
  contract: { path: "/commerce/contracts", attachments: "documents" },
  expense: { path: "/accounting/expenses", attachments: "evidence" },
  file: { path: "/knowledge/files", attachments: "attachments" },
  meeting_minutes: { path: "/governance/meetings", attachments: "documents" },
  journal_entry: { path: "/accounting/journals/entries", attachments: "evidence" },
  payment_request: { path: "/accounting/payment-requests", attachments: "evidence" },
  regulation: { path: "/governance/regulations", attachments: "documents" },
  signature: { path: "/commerce/signatures", attachments: "documents" },
} as const

/** 添付の取り出し、未紐づけ添付の削除、保全（削除停止）とその解除を扱う。 */
export function registerAttachmentTools(server: McpServer) {
  registerApiTool(server, {
    name: "download_attachment",
    description:
      "Download one of my own attachments that is not yet linked to a record to a local file. The content is not returned in the conversation.",
    annotations: toolAnnotations.readOnly,
    input: { attachment_id: attachmentId, output_path: outputPath },
    request: ({ attachment_id, output_path }) => ({
      path: `/system/attachments/${segment(attachment_id)}`,
      outputPath: output_path,
    }),
  })
  // 本体は会話に載せない。人がサインインしたブラウザーで開くURLだけを返す。
  server.registerTool(
    "get_record_attachment_url",
    {
      description:
        "Return the URL that saves an original, a receipt or an invoice attached to a recruitment application (current selectors only), a contract, an expense, a journal entry, meeting minutes or signature verification (kind meeting_minutes, meeting ID and minutes revision), a payment request, a regulation or a signature record, or a version of a file put on a business record (kind file). The content is not returned in the conversation: a signed-in person who can read that record opens the URL in a browser, and the download is audited. Take the ID, revision and attachment_id from the record tools; an attachment is found only under a revision that lists it. A person deciding a request about an expense or a payment request can open its evidence with application_number: in the request payload, the ID is expense_record_id or payment_request_record_id, the revision is expense_record_revision or payment_request_record_revision, and the attachment is an ID in evidence of expense_terms or payment_request_terms. That needs expense:read or payment_request:request.",
      inputSchema: {
        kind: z.enum([
          "recruitment_application",
          "contract",
          "expense",
          "file",
          "meeting_minutes",
          "journal_entry",
          "payment_request",
          "regulation",
          "signature",
        ]),
        id: z.uuid().lowercase().describe("ID of the record"),
        revision: z.number().int().min(1),
        attachment_id: z.uuid().lowercase(),
        application_number: z
          .number()
          .int()
          .positive()
          .optional()
          .describe(
            "Request number, only to open an expense or a payment request as a person who decides it",
          ),
      },
      annotations: toolAnnotations.readOnly,
    },
    async ({ kind, id, revision, attachment_id, application_number }) => {
      if (application_number !== undefined && kind !== "expense" && kind !== "payment_request") {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: "application_number applies only to expense and payment_request",
            },
          ],
        }
      }
      const record = linkedRecords[kind]
      const url = apiUrl(
        `${record.path}/${segment(id)}/revisions/${segment(revision)}/${record.attachments}/${segment(attachment_id)}`,
        currentClient().origin,
      )
      if (application_number !== undefined) {
        url.searchParams.set("application_number", String(application_number))
      }
      return jsonResult({
        url: url.toString(),
        instruction:
          "Ask a person who can read the record to open this URL in a signed-in browser and save the file. Nothing was read here.",
      })
    },
  )
  registerApiTool(server, {
    name: "purge_unlinked_attachments",
    description: `Physically delete attachments that stayed unlinked past the retention period, up to 100 at a time. If some cannot be deleted, the rest are still deleted and the 503 error gives purged_count and failed_attachment_ids; the next call retries them. Cannot be undone. Requires system:admin. ${intentNote}`,
    annotations: toolAnnotations.destructive,
    input: {},
    request: () => ({ path: "/system/attachments/purge-unlinked", method: "POST" }),
  })
  registerApiTool(server, {
    name: "list_attachment_preservations",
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
    name: "create_attachment_preservation",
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
    name: "release_attachment_preservation",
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
