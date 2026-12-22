import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { PlanReportChangeValue } from "@open-base/core/work/plan/domain/values/plan-report-change.value"
import { expect, test } from "vitest"
import { PlanReportEntity } from "@open-base/core/work/plan/domain/entities/plan-report.entity"
import type { PlanPhaseSnapshot } from "@open-base/core/work/plan/domain/entities/plan-phase.entity"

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
const command: Readonly<PlanReportChangeValue> = {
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
    projectId: phase.project_id,
    reporterId: employeeId,
    status: "recorded",
  })
  expect(
    PlanReportEntity.change(null, command, { ...context, employeeId: crypto.randomUUID() }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_reporter_not_assigned" })
  expect(
    PlanReportEntity.change(null, { ...command, reported_on: "2027-04-03" }, context),
  ).toMatchObject({ constructor: ConflictError, code: "plan_report_in_future" })
  expect(
    PlanReportEntity.change(null, command, {
      ...context,
      phase: { ...phase, status: "cancelled" },
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_phase_cancelled" })
  expect(PlanReportEntity.change(null, { ...command, action: "correct" }, context)).toMatchObject({
    constructor: ConflictError,
    code: "invalid_plan_report_transition",
  })
})

test("訂正と取消は本人だけが日を変えずに行い、取り消した報告には版を足さない", () => {
  const recorded = PlanReportEntity.change(null, command, context)
  if (recorded instanceof ApplicationError) {
    throw recorded
  }
  const previous = recordOf(recorded)
  const correct = { ...command, expected_revision: 1, action: "correct" as const, minutes: 300 }
  // 担当を外れた後も、自分の報告は訂正できる。
  expect(
    PlanReportEntity.change(previous, correct, {
      ...context,
      phase: { ...phase, assignee_id: null },
    }),
  ).toMatchObject({ minutes: 300, reporterId: employeeId })
  expect(
    PlanReportEntity.change(previous, correct, { ...context, employeeId: crypto.randomUUID() }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_reporter_required" })
  expect(
    PlanReportEntity.change(previous, { ...correct, reported_on: "2027-04-01" }, context),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_plan_report_transition" })
  const voided = { ...command, expected_revision: 1, action: "void" as const }
  expect(PlanReportEntity.change(previous, { ...voided, minutes: 1 }, context)).toMatchObject({
    constructor: ConflictError,
    code: "invalid_plan_report_transition",
  })
  const done = PlanReportEntity.change(previous, voided, context)
  if (done instanceof ApplicationError) {
    throw done
  }
  expect(done.status).toBe("void")
  expect(
    PlanReportEntity.change(recordOf(done), { ...correct, expected_revision: 2 }, context),
  ).toMatchObject({ constructor: ConflictError, code: "plan_report_void" })
})

test("訂正で報告を同じ案件の別の工程へ移せ、移す先は本人が今担当する有効な工程に限る", () => {
  const recorded = PlanReportEntity.change(null, command, context)
  if (recorded instanceof ApplicationError) {
    throw recorded
  }
  const previous = recordOf(recorded)
  const target: PlanPhaseSnapshot = { ...phase, id: crypto.randomUUID(), name: "Test" }
  const move = {
    ...command,
    expected_revision: 1,
    action: "correct" as const,
    phase_id: target.id,
    reason: "Wrong phase",
  }
  expect(PlanReportEntity.change(previous, move, { ...context, phase: target })).toMatchObject({
    phaseId: target.id,
    projectId: phase.project_id,
    status: "recorded",
  })
  // 移す先として読んだ工程と、命令の工程が違えば拒否する。
  expect(PlanReportEntity.change(previous, move, context)).toMatchObject({
    constructor: ConflictError,
    code: "invalid_plan_report_transition",
  })
  expect(
    PlanReportEntity.change(previous, move, {
      ...context,
      phase: { ...target, project_id: crypto.randomUUID() },
    }),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_plan_report_transition" })
  expect(
    PlanReportEntity.change(previous, move, {
      ...context,
      phase: { ...target, status: "cancelled" },
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_phase_cancelled" })
  expect(
    PlanReportEntity.change(previous, move, {
      ...context,
      phase: { ...target, assignee_id: crypto.randomUUID() },
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_reporter_not_assigned" })
  // 取消は工程を変えない。
  expect(
    PlanReportEntity.change(previous, { ...move, action: "void" }, { ...context, phase: target }),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_plan_report_transition" })
})

function recordOf(entity: PlanReportEntity) {
  return {
    id: entity.id,
    expected_revision: entity.baseRevision,
    phase_id: entity.phaseId,
    reported_on: entity.reportedOn,
    minutes: entity.minutes,
    work: entity.work,
    issues: entity.issues,
    action: entity.action,
    reason: entity.reason,
    project_id: entity.projectId,
    reporter_id: entity.reporterId,
    status: entity.status,
  }
}
