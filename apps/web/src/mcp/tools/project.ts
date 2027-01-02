import { projectHandoverInputSchema } from "@/api/http/work/project-handover-input"
import { stepUpToken } from "@/mcp/lib/step-up-token"
import { stepUpNote } from "@/mcp/lib/step-up-note"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { apiRequest } from "@/mcp/lib/api-request"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { projectInputSchema } from "@/api/http/work/project-input"

/** 記録の種類。案件か工数。 */
const projectRecordKindSchema = z.enum(["project", "effort"])

export function registerProjectTools(server: McpServer) {
  server.tool(
    "list_client_project_records",
    "List visible client projects or effort. For restricted projects the current owner and member_employee_ids define who can access even past revisions. A project includes planned, actual, remaining, forecast, and variance minutes, and the actual minutes of each of its work_items. Effort is only the caller's own unless they hold project:read:all: scope tells whether the list is own or everyone. Set history with a record ID to read its revisions.",
    {
      kind: projectRecordKindSchema,
      id: z.uuid().lowercase().optional(),
      ids: z.array(z.uuid().lowercase()).min(1).optional(),
      status: z
        .array(z.enum(["planned", "active", "completed", "cancelled"]))
        .min(1)
        .optional()
        .describe("Filter projects by status"),
      project_id: z.uuid().lowercase().optional().describe("Filter effort by project"),
      customer_id: z.uuid().lowercase().optional().describe("Filter projects by customer"),
      opportunity_id: z
        .uuid()
        .lowercase()
        .optional()
        .describe("Filter projects by the opportunity they came from"),
      employee_id: z
        .string()
        .regex(/^\S{1,128}$/)
        .optional()
        .describe("Filter effort by the employee who recorded it"),
      from: z.iso.date().optional().describe("Filter effort by the day worked, on or after"),
      to: z.iso.date().optional().describe("Filter effort by the day worked, on or before"),
      search: z.string().trim().min(1).max(200).optional().describe("Search project names"),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    async ({ ids, status, ...query }) => {
      const search = new URLSearchParams([
        ...(ids ?? []).map((id) => ["ids", id]),
        ...(status ?? []).map((value) => ["status", value]),
      ])
      return jsonResult(await apiRequest(`/work/projects?${search.toString()}`, { query }))
    },
  )
  server.tool(
    "save_client_project_records",
    "Create or revise a project record at the user's request. Use exact Company employee IDs for the owner, members and successor. Include kind, UUID id, expected_revision (0 for creation) and the full record. For restricted projects send member_employee_ids with the employees who can access the project in addition to its owner ([] for owner only). Only the current owner can change that list or make the project public with null. Omission is public only when creating a project or revising a public one. work_items divide a project so that effort can be counted part by part; they are not the work items of the tasks tools. Always send the whole list, or [] for none. Effort can point only at an open item of its project with work_item_id, or null for none. An item that effort points at cannot be removed: close it. opportunity_id names the opportunity a project came from: leave it null when the project has an allocation, since the order already tells, and it is refused then or when that opportunity was cancelled. completed_on is the day the work ended, today or earlier, and only a completed project has one. Leaving either out sets it to null, so send the current value back when you revise. The reason is optional. Only the recorder can change effort. Retry a failed request with the same body and key.",
    {
      idempotency_key: z.uuid().lowercase(),
      record: projectInputSchema,
    },
    async ({ idempotency_key, record }) => ({
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(
            await apiRequest("/work/projects", {
              method: "POST",
              json: record,
              idempotencyKey: idempotency_key,
            }),
          ),
        },
      ],
    }),
  )
  server.tool(
    "hand_over_client_project",
    `Only a human system administrator with project read and write permissions can list restricted project IDs and revisions for a retired owner, or transfer one to another active employee. Requires explicit user intent. For a transfer include a reason and the latest revision. ${stepUpNote}`,
    {
      idempotency_key: z.uuid().lowercase(),
      step_up_token: stepUpToken,
      command: projectHandoverInputSchema,
    },
    async ({ idempotency_key, command, step_up_token }) =>
      jsonResult(
        await apiRequest("/work/projects/handovers", {
          method: "POST",
          json: command,
          idempotencyKey: idempotency_key,
          stepUpToken: step_up_token,
        }),
      ),
  )
  server.tool(
    "delete_client_project_record",
    "Delete a client project or an effort record with all its versions only with explicit user intent, including a completed or cancelled project and a voided effort. Anyone who can record effort can delete effort in projects available to them. A project that still has effort, plan phases, daily reports or files is refused: delete those first. A project that a billing plan or a revenue schedule names is always refused, because those are never deleted: cancel the project instead. Pass the kind and the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404.",
    {
      kind: projectRecordKindSchema,
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().positive().max(2147483647),
    },
    toolAnnotations.destructive,
    async ({ kind, id, expected_revision }) =>
      jsonResult(
        await apiRequest(`/work/projects/${segment(id)}`, {
          method: "DELETE",
          query: { kind, expected_revision },
        }),
      ),
  )
}
