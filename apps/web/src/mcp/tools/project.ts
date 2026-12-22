import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { apiRequest } from "@/mcp/lib/api-request"
import { destructive } from "@/mcp/lib/api-tool"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { ClientProjectChangeValue } from "@open-base/core/work/project/domain/values/client-project-change.value"

export function registerProjectTools(server: McpServer) {
  server.tool(
    "project_records",
    "List client projects or effort. A project includes planned, actual, remaining, forecast, and variance minutes. Set history with a record ID to read its revisions.",
    {
      kind: z.enum(ClientProjectChangeValue.recordKinds),
      id: z.uuid().optional(),
      project_id: z.uuid().optional().describe("Filter effort by project"),
      customer_id: z.uuid().optional().describe("Filter projects by customer"),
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
      idempotency_key: z.uuid(),
      record: ClientProjectChangeValue.schema,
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
    "Delete a client project or an effort record with all its versions only with explicit user intent, including a completed or cancelled project and a voided effort. Effort can be deleted only by the person who recorded it; other people's effort is not found. A project that still has effort, plan phases or daily reports is refused: delete those first. Pass the kind and the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404. The deletion is kept in the audit log.",
    {
      kind: z.enum(ClientProjectChangeValue.recordKinds),
      id: z.uuid(),
      expected_revision: z.number().int().positive().max(2147483647),
    },
    destructive,
    async ({ kind, id, expected_revision }) =>
      jsonResult(
        await apiRequest(`/work/projects/${segment(id)}`, {
          method: "DELETE",
          query: { kind, expected_revision },
        }),
      ),
  )
}
