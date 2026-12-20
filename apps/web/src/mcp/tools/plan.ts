import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { jsonResult, readOnly, segment, write } from "@/mcp/lib/api-tool"
import { apiRequest } from "@/mcp/lib/api-client"
import {
  planPhaseCommandSchema,
  planReportCommandSchema,
} from "@open-base/core/work/plan/domain/plan-command"

const page = {
  id: z.uuid().optional(),
  search: z.string().trim().min(1).max(200).optional(),
  history: z.boolean().optional(),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}

/** 案件の工程、節目、依存と、担当者の日々の作業報告。報告の時間は案件の工数にも勤務時間にもしない。 */
export function registerPlanTools(server: McpServer) {
  server.tool(
    "plan_phase_records",
    "List the phases and milestones of client projects with their parent, assignee, planned start and end dates, predecessors and progress. Without history each row also carries the baseline dates from the first version and the start and end variance in days. Set project_id or parent_id to narrow, and history with an ID to read every version.",
    { ...page, project_id: z.uuid().optional(), parent_id: z.uuid().optional() },
    readOnly,
    async (query) => jsonResult(await apiRequest("/work/plans/phases", { query })),
  )
  server.tool(
    "plan_phase_save",
    "Register, revise or cancel a phase or milestone of a client project only with explicit user intent. The project must be planned or active; completed and cancelled projects are read-only. Expected revision 0 registers it; its project, parent and kind never change afterwards. A milestone is a single day and cannot have children. A parent must be an active phase of the same project, and the tree is at most three levels deep. depends_on lists predecessor phases that finish before this one starts; newly added predecessors must be active phases of the same project, and any dependency cycle is rejected. A new assignee must be an active employee. Cancelling keeps the content, is final, and needs no active children; phases depending on it keep their records. Retry with the same body and key.",
    { idempotency_key: z.uuid(), record: planPhaseCommandSchema },
    { ...write, idempotentHint: true },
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
    "plan_phase_impact",
    "List the phases and milestones affected when a phase is delayed, nearest first. A delay passes to phases that depend on it and to parent phases; cancelled phases are left out and pass nothing on. Planned dates are not moved and the length of the delay is not computed.",
    { phase_id: z.uuid() },
    readOnly,
    async ({ phase_id }) =>
      jsonResult(await apiRequest(`/work/plans/phases/${segment(phase_id)}/impact`, {})),
  )
  server.tool(
    "plan_report_records",
    "List daily work reports with the work done, issues and minutes reported by each assignee. Reports are separate from project effort and attendance and do not change either. Filter by project_id, phase_id or reporter_id, and by reported date with from and to.",
    {
      ...page,
      project_id: z.uuid().optional(),
      phase_id: z.uuid().optional(),
      reporter_id: z.uuid().optional(),
      from: z.iso.date().optional(),
      to: z.iso.date().optional(),
    },
    readOnly,
    async (query) => jsonResult(await apiRequest("/work/plans/reports", { query })),
  )
  server.tool(
    "plan_report_save",
    "Record, correct or void the caller's daily work report on a phase only with explicit user intent. Only the phase's current assignee can record, for a day no later than today, and only one report per phase and day. Only the reporter can correct or void it; the phase and day never change. The project must be planned or active. minutes is a whole number of minutes and is not added to project effort. Voiding keeps the content and is final. Retry with the same body and key.",
    { idempotency_key: z.uuid(), record: planReportCommandSchema },
    { ...write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/work/plans/reports", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
}
