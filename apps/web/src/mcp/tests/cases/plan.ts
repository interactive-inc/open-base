import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const projectId = crypto.randomUUID()
const phaseId = crypto.randomUUID()
const phase = {
  id: phaseId,
  expected_revision: 0,
  project_id: projectId,
  parent_id: null,
  kind: "phase",
  name: "Design",
  description: "",
  assignee_id: crypto.randomUUID(),
  starts_on: "2027-04-01",
  ends_on: "2027-04-30",
  depends_on: [],
  progress: "not_started",
  action: "register",
  reason: "Kick-off",
}
const report = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  phase_id: phaseId,
  reported_on: "2027-04-02",
  minutes: 240,
  work: "Drafted the screen list",
  issues: "",
  action: "record",
  reason: "Daily report",
}
const key = crypto.randomUUID()

export const planCases: ToolCase[] = [
  {
    tool: "plan_phase_records",
    args: { project_id: projectId, limit: 10 },
    method: "GET",
    path: "/work/plans/phases",
    query: { project_id: projectId, limit: "10" },
  },
  {
    tool: "plan_phase_save",
    args: { idempotency_key: key, record: phase },
    method: "POST",
    path: "/work/plans/phases",
    body: phase,
    headers: { "idempotency-key": key },
  },
  {
    tool: "plan_phase_impact",
    args: { phase_id: phaseId },
    method: "GET",
    path: `/work/plans/phases/${phaseId}/impact`,
  },
  {
    tool: "plan_report_records",
    args: { phase_id: phaseId, from: "2027-04-01" },
    method: "GET",
    path: "/work/plans/reports",
    query: { phase_id: phaseId, from: "2027-04-01" },
  },
  {
    tool: "plan_report_save",
    args: { idempotency_key: key, record: report },
    method: "POST",
    path: "/work/plans/reports",
    body: report,
    headers: { "idempotency-key": key },
  },
  {
    tool: "plan_phase_delete",
    args: { phase_id: phaseId, expected_revision: 2 },
    method: "DELETE",
    path: `/work/plans/phases/${phaseId}`,
    query: { expected_revision: "2" },
  },
  {
    tool: "plan_report_delete",
    args: { report_id: report.id, expected_revision: 1 },
    method: "DELETE",
    path: `/work/plans/reports/${report.id}`,
    query: { expected_revision: "1" },
  },
]
