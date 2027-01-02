import { planPhaseInputSchema } from "@/api/http/work/plan-phase-input"
import { planReportInputSchema } from "@/api/http/work/plan-report-input"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"

const page = {
  id: z.uuid().lowercase().optional(),
  search: z.string().trim().min(1).max(200).optional(),
  history: z.boolean().optional(),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}

/** 案件の工程、節目、依存と、担当者の日々の作業報告。報告の時間は案件の工数にも勤務時間にもしない。 */
export function registerPlanTools(server: McpServer) {
  server.tool(
    "list_project_phases",
    "List the phases and milestones of client projects with their parent, assignee, planned start and end dates, predecessors and progress. Without history each row also carries the baseline dates from the first version and the start and end variance in days. Use overdue_on for active unfinished phases ending before that date or baseline_revision with id to compare with a specific version. Set project_id or parent_id to narrow, and history with an ID to read every version.",
    {
      ...page,
      project_id: z.uuid().lowercase().optional(),
      parent_id: z.uuid().lowercase().optional(),
      overdue_on: z.iso.date().optional(),
      baseline_revision: z.number().int().positive().max(2147483647).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/work/plans/phases", { query })),
  )
  server.tool(
    "save_project_phase",
    "Register, revise or cancel a phase or milestone of a client project only with explicit user intent. The project must be planned or active; completed and cancelled projects are read-only. Expected revision 0 registers it; its project, parent and kind never change afterwards. A milestone is a single day and cannot have children. A parent must be an active phase of the same project, and the tree is at most three levels deep. depends_on lists predecessors. Optional dependency_rules specify relation and calendar lag_days by predecessor phase_id, defaulting to finish_start with zero days of lag; newly added predecessors must be active phases of the same project, and any dependency cycle is rejected. A new assignee must be an active employee. Cancelling keeps the content, is final, and needs no active children; phases depending on it keep their records. To remove a phase entirely use delete_project_phase. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: planPhaseInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/work/plans/phases", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "list_affected_project_phases",
    "List the phases and milestones affected when a phase is delayed, nearest first. A delay passes to phases that depend on it and to parent phases; cancelled phases are left out and pass nothing on. Planned dates are not moved and the length of the delay is not computed.",
    { phase_id: z.uuid().lowercase() },
    toolAnnotations.readOnly,
    async ({ phase_id }) =>
      jsonResult(await apiRequest(`/work/plans/phases/${segment(phase_id)}/impact`, {})),
  )
  server.tool(
    "delete_project_phase",
    "Delete a phase or milestone with all its versions only with explicit user intent. Plans are working records for improving the work, so a phase that is no longer useful can be removed instead of cancelled. A phase that still has child phases (even cancelled ones), phases that depend on it, or reports on it is refused: delete or move those first and remove the dependency. A completed or cancelled project is allowed. Pass the revision from a fresh read as expected_revision; after a 409 read again.",
    {
      phase_id: z.uuid().lowercase(),
      expected_revision: z.number().int().positive().max(2147483647),
    },
    toolAnnotations.destructive,
    async ({ phase_id, expected_revision }) =>
      jsonResult(
        await apiRequest(`/work/plans/phases/${segment(phase_id)}`, {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
  server.tool(
    "list_daily_work_reports",
    "List daily work reports with the work done, issues and minutes reported by each assignee. Reports are separate from project effort and attendance and do not change either. Filter by project_id, phase_id or reporter_id, and by reported date with from and to.",
    {
      ...page,
      project_id: z.uuid().lowercase().optional(),
      phase_id: z.uuid().lowercase().optional(),
      reporter_id: z
        .string()
        .regex(/^\S{1,128}$/)
        .optional(),
      from: z.iso.date().optional(),
      to: z.iso.date().optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/work/plans/reports", { query })),
  )
  server.tool(
    "save_daily_work_report",
    "Record, correct or void the caller's daily work report on a phase only with explicit user intent. Only the phase's current assignee can record, for a day no later than today, and only one report per phase and day. Only the reporter can correct or void it; the day never changes. A correction may move the report to another active phase of the same project that the reporter is currently assigned to, if they have no other report on that phase and day. The project must be planned or active. minutes is a whole number of minutes and is not added to project effort. Voiding keeps the content and is final. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: planReportInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/work/plans/reports", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "delete_daily_work_report",
    "Delete a daily work report, whoever wrote it, with all its versions only with explicit user intent, including a voided one. A completed or cancelled project is allowed. Pass the revision from a fresh read as expected_revision; after a 409 read again.",
    {
      report_id: z.uuid().lowercase(),
      expected_revision: z.number().int().positive().max(2147483647),
    },
    toolAnnotations.destructive,
    async ({ report_id, expected_revision }) =>
      jsonResult(
        await apiRequest(`/work/plans/reports/${segment(report_id)}`, {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
}
