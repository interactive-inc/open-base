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
    "project_records",
    "List client projects or effort. A project includes planned, actual, remaining, forecast, and variance minutes. Set history with a record ID to read its revisions.",
    {
      kind: projectRecordKindSchema,
      id: z.uuid().lowercase().optional(),
      project_id: z.uuid().lowercase().optional().describe("Filter effort by project"),
      customer_id: z.uuid().lowercase().optional().describe("Filter projects by customer"),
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
    async (query) => ({
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(await apiRequest("/work/projects", { query })),
        },
      ],
    }),
  )
  server.tool(
    "project_save",
    "Create or revise a project record at the user's request. Include kind, UUID id, expected_revision (0 for creation) and the full record. The reason is optional. Only the recorder can change effort. Retry a failed request with the same body and key.",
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
    "project_delete",
    "Delete a client project or an effort record with all its versions only with explicit user intent, including a completed or cancelled project and a voided effort. Anyone who can record effort can delete any effort record. A project that still has effort, plan phases or daily reports is refused: delete those first. Pass the kind and the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404.",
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
