import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { registerApiTool } from "@/mcp/lib/api-tool"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { segment } from "@/mcp/lib/segment"
import { intentNote } from "@/mcp/lib/intent-note"
import { outputPath } from "@/mcp/lib/output-path"
import { stepUpNote } from "@/mcp/lib/step-up-note"
import { stepUpToken } from "@/mcp/lib/step-up-token"

const workItemId = z.uuid().lowercase().describe("Work item ID")
const content = z.string().trim().min(1).max(10000)
const digest = z.string().regex(/^[0-9a-f]{64}$/)
const command = {
  commandId: z
    .uuid()
    .lowercase()
    .describe("New UUID per command; reuse it when retrying the same command"),
  expectedRevision: z
    .number()
    .int()
    .nonnegative()
    .max(Number.MAX_SAFE_INTEGER)
    .describe("Revision you read"),
  reason: z.string().trim().min(1).max(1000),
}
const retryNote = "Reuse the same commandId when retrying; after a conflict read the history again."

/** 依頼・受領・成果・確認・引き継ぎ・中止の作業の記録を扱う。確認と引き継ぎは人の再認証が要る。 */
export function registerTaskTools(server: McpServer) {
  registerApiTool(server, {
    name: "list_work_items",
    description: "List work items I participate in or administer. Continue with after.",
    annotations: toolAnnotations.readOnly,
    input: {
      after: z.uuid().lowercase().optional(),
      limit: z.number().int().min(1).max(50).optional(),
    },
    request: (query) => ({ path: "/work/tasks", query }),
  })
  registerApiTool(server, {
    name: "get_work_item",
    description: "Read the latest revision of a work item, including its result and handover.",
    annotations: toolAnnotations.readOnly,
    input: { id: workItemId },
    request: ({ id }) => ({ path: `/work/tasks/${segment(id)}` }),
  })
  registerApiTool(server, {
    name: "get_work_item_history",
    description: "Read the immutable revision history of a work item. Continue with after.",
    annotations: toolAnnotations.readOnly,
    input: {
      id: workItemId,
      after: z.number().int().nonnegative().optional(),
      limit: z.number().int().min(1).max(50).optional(),
    },
    request: ({ id, ...query }) => ({ path: `/work/tasks/${segment(id)}/history`, query }),
  })
  registerApiTool(server, {
    name: "download_work_item_evidence",
    description:
      "Download an evidence attachment of a work item to a local file. The content is not returned in the conversation.",
    annotations: toolAnnotations.readOnly,
    input: {
      id: workItemId,
      attachment_id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/),
      output_path: outputPath,
    },
    request: ({ id, attachment_id, output_path }) => ({
      path: `/work/tasks/${segment(id)}/evidence/${segment(attachment_id)}`,
      outputPath: output_path,
    }),
  })
  registerApiTool(server, {
    name: "create_work_item",
    description: `Request work from an assignee with instructions and acceptance criteria; you become accountable. ${intentNote} ${retryNote}`,
    annotations: toolAnnotations.write,
    input: {
      id: workItemId,
      ...command,
      expectedRevision: z.literal(0),
      title: z.string().trim().min(1).max(300),
      instructions: content,
      acceptanceCriteria: content,
      assigneeAccountId: z.uuid().lowercase(),
      dueAt: z.iso.datetime().nullable(),
      previousRevisionId: z.uuid().lowercase().nullable(),
    },
    request: (body) => ({ path: "/work/tasks", method: "POST", json: body }),
  })
  registerApiTool(server, {
    name: "accept_work_item",
    description: `Accept a work item offered to me as the assignee. ${intentNote} ${retryNote}`,
    annotations: toolAnnotations.write,
    input: { id: workItemId, ...command },
    request: ({ id, ...body }) => ({
      path: `/work/tasks/${segment(id)}/accept`,
      method: "POST",
      json: body,
    }),
  })
  registerApiTool(server, {
    name: "submit_work_item",
    description: `Submit a result for review with a summary and evidence attachments (attachment_id and sha256). ${intentNote} ${retryNote}`,
    annotations: toolAnnotations.write,
    input: {
      id: workItemId,
      ...command,
      result: z.strictObject({
        summary: content,
        evidence: z.array(
          z.strictObject({ attachmentId: z.string().min(1).max(64), sha256: digest }),
        ),
      }),
    },
    request: ({ id, ...body }) => ({
      path: `/work/tasks/${segment(id)}/results`,
      method: "POST",
      json: body,
    }),
  })
  for (const [name, action, summary] of [
    [
      "approve_work_item",
      "approve",
      "As the accountable person, confirm the exact result (resultId and resultDigest from a fresh read) and complete the work item.",
    ],
    [
      "return_work_item",
      "return",
      "As the accountable person, ask for corrections to the exact result (resultId and resultDigest from a fresh read).",
    ],
  ] as const) {
    registerApiTool(server, {
      name,
      description: `${summary} ${intentNote} ${stepUpNote} ${retryNote}`,
      annotations: toolAnnotations.write,
      input: {
        id: workItemId,
        ...command,
        resultId: z.uuid().lowercase(),
        resultDigest: digest,
        step_up_token: stepUpToken,
      },
      request: ({ id, step_up_token, ...body }) => ({
        path: `/work/tasks/${segment(id)}/${action}`,
        method: "POST",
        json: body,
        stepUpToken: step_up_token,
      }),
    })
  }
  registerApiTool(server, {
    name: "request_work_item_handover",
    description: `Ask another person to take over accountability for a work item; they must accept it. ${intentNote} ${stepUpNote} ${retryNote}`,
    annotations: toolAnnotations.write,
    input: {
      id: workItemId,
      ...command,
      toAccountId: z.uuid().lowercase(),
      step_up_token: stepUpToken,
    },
    request: ({ id, step_up_token, ...body }) => ({
      path: `/work/tasks/${segment(id)}/handovers`,
      method: "POST",
      json: body,
      stepUpToken: step_up_token,
    }),
  })
  for (const [name, path, summary] of [
    ["accept_work_item_handover", "handovers/accept", "Accept accountability handed over to me."],
    [
      "decline_work_item_handover",
      "handovers/decline",
      "Decline accountability handed over to me.",
    ],
  ] as const) {
    registerApiTool(server, {
      name,
      description: `${summary} ${intentNote} ${stepUpNote} ${retryNote}`,
      annotations: toolAnnotations.write,
      input: {
        id: workItemId,
        ...command,
        handoverId: z.uuid().lowercase(),
        step_up_token: stepUpToken,
      },
      request: ({ id, step_up_token, ...body }) => ({
        path: `/work/tasks/${segment(id)}/${path}`,
        method: "POST",
        json: body,
        stepUpToken: step_up_token,
      }),
    })
  }
  registerApiTool(server, {
    name: "cancel_work_item",
    description: `As the accountable person, cancel a work item. ${intentNote} ${stepUpNote} ${retryNote}`,
    annotations: toolAnnotations.destructive,
    input: { id: workItemId, ...command, step_up_token: stepUpToken },
    request: ({ id, step_up_token, ...body }) => ({
      path: `/work/tasks/${segment(id)}/cancel`,
      method: "POST",
      json: body,
      stepUpToken: step_up_token,
    }),
  })
  registerApiTool(server, {
    name: "delete_work_item",
    description: `Delete a work item you take part in with all its revisions and evidence records, including a cancelled one. A work item whose result was approved is refused and stays as recorded, and so is one that a later work item names as its previous revision. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404. ${intentNote}`,
    annotations: toolAnnotations.destructive,
    input: {
      id: workItemId,
      expected_revision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    },
    request: ({ id, expected_revision }) => ({
      path: `/work/tasks/${segment(id)}`,
      method: "DELETE",
      query: { expected_revision },
    }),
  })
}
