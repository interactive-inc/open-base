import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { attendanceTotalsQuerySchema } from "@/api/http/attendance/attendance-totals-query"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { apiRequest } from "@/mcp/lib/api-request"

export function registerAttendanceTotals(server: McpServer) {
  server.tool(
    "get_attendance_totals",
    "Read monthly work and approved overtime in milliseconds, missing punches, pending changes and source revisions. Requires all-employee access to shifts and schedules. Use inclusive YYYY-MM months, up to 12. Continue with next_cursor as cursor and the same filters. Legacy offset can skip rows after cancellation. Never combine offset and cursor. Held shifts are excluded until resolved. over_ms counts daily excess over eight hours only. health_excess_ms uses calendar-month hours less 40 hours per seven calendar days. Always check health_complete. When false, resolve health_issues first. Null means unknown. health_over_80h still warns when recorded hours already exceed the threshold. health_closed includes settled shifts only, health_recorded also includes unsettled hours. Both exclude held shifts. For a regular 40-hour week only, supply week_start and statutory_holiday together (Sunday 0 through Saturday 6). Set include_leave to true to reconcile full absences with taken leave. This also requires leave management and organization management access. With regulation read access, set include_agreement to true to find overtime agreements by work date. Review next and missing for filing, employee notice or limits. If multiple candidates exist, confirm the workplace and repeat with agreement_id. A match confirms recorded evidence only. Compare actual shifts separately from approvals.",
    attendanceTotalsQuerySchema.shape,
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/attendance/totals", { query })),
  )
}
