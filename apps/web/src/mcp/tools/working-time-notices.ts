import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { workingTimeNoticeInputSchema } from "@/api/http/attendance/working-time-notice-input"
import { apiRequest } from "@/mcp/lib/api-request"
import { jsonResult } from "@/mcp/lib/json-result"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"

const path = "/attendance/shifts/notices"

export function registerWorkingTimeNotices(server: McpServer) {
  server.tool(
    "list_working_time_notices",
    "List monthly working time calculations, employee notices and information provided to occupational physicians. Set self=true without employee_id or history for your own hours only. Otherwise organization management and all-employee shift access required. For history include an ID.",
    {
      self: z.boolean().optional(),
      employee_id: workingTimeNoticeInputSchema.shape.employee_id.optional(),
      month: workingTimeNoticeInputSchema.shape.month.optional(),
      id: z.uuid().lowercase().optional(),
      history: z.boolean().optional(),
      offset: z.number().int().nonnegative().optional(),
      limit: z.number().int().positive().max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(path, { query })),
  )
  server.tool(
    "save_working_time_notice",
    "With explicit user intent, record a past month's over-80-hour calculation with all closed shift IDs and revisions in monthly order. Review health_issues in get_attendance_totals. When all recorded shifts are settled and already exceed the threshold, notify even if schedules remain unverified. Only actual shifts count. Recalculate if shifts change. Start with calculated, revision 0, both deliveries null. For employee_notice copy health_excess_ms from the calculation, record channel, outcome, at and evidence_id. Check unknown outcomes before resending. On failure retry with a new evidence ID and the latest revision, using an alternative channel when needed. Does not send a notification or record interview or medical information.",
    { record: workingTimeNoticeInputSchema, idempotency_key: z.uuid().lowercase() },
    { ...toolAnnotations.destructive, idempotentHint: true },
    async ({ record, idempotency_key }) =>
      jsonResult(
        await apiRequest(path, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
}
