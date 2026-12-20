import { expect, test } from "vitest"
import { PlanReportEntity } from "@open-base/core/work/plan/domain/entities/plan-report.entity"
import type { PlanPhaseSnapshot } from "@open-base/core/work/plan/domain/entities/plan-phase.entity"
import type { PlanReportCommand } from "@open-base/core/work/plan/domain/plan-command"

const employeeId = crypto.randomUUID()
const phase: PlanPhaseSnapshot = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  project_id: crypto.randomUUID(),
  parent_id: null,
  kind: "phase",
  name: "Build",
  description: "",
  assignee_id: employeeId,
  starts_on: "2027-04-01",
  ends_on: "2027-04-30",
  depends_on: [],
  progress: "in_progress",
  action: "register",
  reason: "Plan",
  depth: 1,
  status: "active",
}
const command: PlanReportCommand = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  phase_id: phase.id,
  reported_on: "2027-04-02",
  minutes: 240,
  work: "Built the login screen",
  issues: "",
  action: "record",
  reason: "Daily report",
}
const context = { employeeId, today: "2027-04-02", phase }

test("記録は工程の今の担当者が今日までの日に行い、案件と報告した人を版に残す", () => {
  expect(PlanReportEntity.change(null, command, context)).toMatchObject({
    snapshot: { project_id: phase.project_id, reporter_id: employeeId, status: "recorded" },
  })
  expect(
    PlanReportEntity.change(null, command, { ...context, employeeId: crypto.randomUUID() }),
  ).toBe("plan_reporter_not_assigned")
  expect(PlanReportEntity.change(null, { ...command, reported_on: "2027-04-03" }, context)).toBe(
    "plan_report_in_future",
  )
  expect(
    PlanReportEntity.change(null, command, {
      ...context,
      phase: { ...phase, status: "cancelled" },
    }),
  ).toBe("plan_phase_cancelled")
  expect(PlanReportEntity.change(null, { ...command, action: "correct" }, context)).toBe(
    "invalid_plan_report_transition",
  )
})

test("訂正と取消は本人だけが工程と日を変えずに行い、取り消した報告には版を足さない", () => {
  const recorded = PlanReportEntity.change(null, command, context)
  if (typeof recorded === "string") throw new Error(recorded)
  const previous = recorded.snapshot
  const correct = { ...command, expected_revision: 1, action: "correct" as const, minutes: 300 }
  // 担当を外れた後も、自分の報告は訂正できる。
  expect(
    PlanReportEntity.change(previous, correct, {
      ...context,
      phase: { ...phase, assignee_id: null },
    }),
  ).toMatchObject({ snapshot: { minutes: 300, reporter_id: employeeId } })
  expect(
    PlanReportEntity.change(previous, correct, { ...context, employeeId: crypto.randomUUID() }),
  ).toBe("plan_reporter_required")
  expect(
    PlanReportEntity.change(previous, { ...correct, reported_on: "2027-04-01" }, context),
  ).toBe("invalid_plan_report_transition")
  const voided = { ...command, expected_revision: 1, action: "void" as const }
  expect(PlanReportEntity.change(previous, { ...voided, minutes: 1 }, context)).toBe(
    "invalid_plan_report_transition",
  )
  const done = PlanReportEntity.change(previous, voided, context)
  if (typeof done === "string") throw new Error(done)
  expect(done.snapshot.status).toBe("void")
  expect(
    PlanReportEntity.change(done.snapshot, { ...correct, expected_revision: 2 }, context),
  ).toBe("plan_report_void")
})
