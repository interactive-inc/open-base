import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { PlanReportChangeValue } from "@open-base/core/delivery/plan/domain/values/plan-report-change.value"
import { expect, test } from "vitest"
import { PlanReportEntity } from "@open-base/core/delivery/plan/domain/entities/plan-report.entity"
import { PlanPhaseChangeValue } from "@open-base/core/delivery/plan/domain/values/plan-phase-change.value"
import { PlanPhaseEntity } from "@open-base/core/delivery/plan/domain/entities/plan-phase.entity"

type Reporting = Parameters<typeof PlanReportEntity.open>[1]

const employeeId = crypto.randomUUID()
type Fields = ConstructorParameters<typeof PlanReportChangeValue>[0]

type PhaseFields = ConstructorParameters<typeof PlanPhaseChangeValue>[0]

const phaseFields: PhaseFields = {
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
}

const phaseOf = (fields: Partial<PhaseFields> = {}, depth = 1) =>
  new PlanPhaseEntity({
    version: new PlanPhaseChangeValue({ ...phaseFields, ...fields }),
    depth,
  })

const phase = phaseOf()
const command: Fields = {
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
const open = (fields: Partial<Fields>, reporting: Reporting) =>
  PlanReportEntity.open(new PlanReportChangeValue({ ...command, ...fields }), reporting)

const change = (previous: PlanReportEntity, fields: Fields, reporting: Reporting) =>
  previous.change(new PlanReportChangeValue(fields), reporting)

const context = { employeeId, today: "2027-04-02", phase }

test("記録は工程の今の担当者が今日までの日に行い、案件と報告した人を版に残す", () => {
  expect(open({}, context)).toMatchObject({
    projectId: phase.version.project_id,
    reporterId: employeeId,
    status: "recorded",
  })
  expect(open({}, { ...context, employeeId: crypto.randomUUID() })).toMatchObject({
    constructor: ConflictError,
    code: "plan_reporter_not_assigned",
  })
  expect(open({ reported_on: "2027-04-03" }, context)).toMatchObject({
    constructor: ConflictError,
    code: "plan_report_in_future",
  })
  expect(
    open(
      {},
      {
        ...context,
        phase: phaseOf({ expected_revision: 1, action: "cancel" }),
      },
    ),
  ).toMatchObject({ constructor: ConflictError, code: "plan_phase_cancelled" })
  expect(open({ action: "correct" }, context)).toMatchObject({
    constructor: ConflictError,
    code: "invalid_plan_report_transition",
  })
})

test("訂正と取消は本人だけが日を変えずに行い、取り消した報告には版を足さない", () => {
  const recorded = open({}, context)
  if (recorded instanceof ApplicationError) {
    throw recorded
  }
  const correct = { ...command, expected_revision: 1, action: "correct" as const, minutes: 300 }
  // 担当を外れた後も、自分の報告は訂正できる。
  expect(
    change(recorded, correct, {
      ...context,
      phase: phaseOf({ assignee_id: null }),
    }),
  ).toMatchObject({ version: { minutes: 300 }, reporterId: employeeId })
  expect(change(recorded, correct, { ...context, employeeId: crypto.randomUUID() })).toMatchObject({
    constructor: ConflictError,
    code: "plan_reporter_required",
  })
  expect(change(recorded, { ...correct, reported_on: "2027-04-01" }, context)).toMatchObject({
    constructor: ConflictError,
    code: "invalid_plan_report_transition",
  })
  const voided = { ...command, expected_revision: 1, action: "void" as const }
  expect(change(recorded, { ...voided, minutes: 1 }, context)).toMatchObject({
    constructor: ConflictError,
    code: "invalid_plan_report_transition",
  })
  const done = change(recorded, voided, context)
  if (done instanceof ApplicationError) {
    throw done
  }
  expect(done.status).toBe("void")
  expect(change(done, { ...correct, expected_revision: 2 }, context)).toMatchObject({
    constructor: ConflictError,
    code: "plan_report_void",
  })
})

test("訂正で報告を同じ案件の別の工程へ移せ、移す先は本人が今担当する有効な工程に限る", () => {
  const recorded = open({}, context)
  if (recorded instanceof ApplicationError) {
    throw recorded
  }
  const target = phaseOf({ id: crypto.randomUUID(), name: "Test" })
  const move = {
    ...command,
    expected_revision: 1,
    action: "correct" as const,
    phase_id: target.id,
    reason: "Wrong phase",
  }
  expect(change(recorded, move, { ...context, phase: target })).toMatchObject({
    version: { phase_id: target.id },
    projectId: phase.version.project_id,
    status: "recorded",
  })
  // 移す先として読んだ工程と、命令の工程が違えば拒否する。
  expect(change(recorded, move, context)).toMatchObject({
    constructor: ConflictError,
    code: "invalid_plan_report_transition",
  })
  expect(
    change(recorded, move, {
      ...context,
      phase: phaseOf({ id: target.id, project_id: crypto.randomUUID() }),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_plan_report_transition" })
  expect(
    change(recorded, move, {
      ...context,
      phase: phaseOf({ id: target.id, expected_revision: 1, action: "cancel" }),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_phase_cancelled" })
  expect(
    change(recorded, move, {
      ...context,
      phase: phaseOf({ id: target.id, assignee_id: crypto.randomUUID() }),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_reporter_not_assigned" })
  // 取消は工程を変えない。
  expect(
    change(recorded, { ...move, action: "void" }, { ...context, phase: target }),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_plan_report_transition" })
})
