import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { leaveGrantInputSchema } from "@/api/http/attendance/leave-grant-input"
import { apiRequest } from "@/mcp/lib/api-request"
import { jsonResult } from "@/mcp/lib/json-result"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"

const path = "/attendance/leave/grants"

export function registerLeaveGrantTools(server: McpServer) {
  server.tool(
    "list_leave_grants",
    "List your leave grants and balances as of on (default today), using the latest corrections. Only recorded deductions count. Compare the included deductions and their revisions with list_leave_records using register=true for unlinked or inconsistent usage. Statutory grants in days may include hourly deductions under the recorded agreement. For history pass one grant ID and omit on. Looking up another employee requires organization and leave management.",
    {
      employee_id: z
        .string()
        .regex(/^\S{1,128}$/)
        .optional(),
      id: z.uuid().lowercase().optional(),
      on: z.iso.date().optional(),
      history: z.boolean().optional(),
      offset: z.number().int().nonnegative().optional(),
      limit: z.number().int().positive().max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(path, { query })),
  )
  server.tool(
    "save_leave_grant",
    "With explicit user intent, grant leave to another employee or correct a grant. Requires organization and leave management. Reference the policy version and source. Dates are inclusive. Supply annual_basis with the applicable base date and statutory or additional kind when known for annual leave. The amount uses days or hours in half-unit steps. Carryover is null or a positive limit and later expiry. For statutory leave grant days and provide annual_basis.hourly only with a documented agreement, hours_per_day and allocated_hours for this grant. Do not infer entitlements or convert units. Use expected_revision 0 to create, otherwise the latest revision. Retry with the same key and body.",
    { idempotency_key: z.uuid().lowercase(), record: leaveGrantInputSchema },
    { ...toolAnnotations.destructive, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(path, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
}
