import { ConflictError } from "@open-base/core/lib/errors"
import type { PlanReportChangeValue } from "@open-base/core/work/plan/domain/values/plan-report-change.value"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { PlanReportRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-report.repository"
import { PlanPhaseRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-phase.repository"
import { expect, test } from "vitest"
import { RecordPlanReport } from "@open-base/core/work/plan/application/record-plan-report"
import type { PlanPhaseSnapshot } from "@open-base/core/work/plan/domain/entities/plan-phase.entity"
import type {
  PlanReportEntity,
  PlanReportSnapshot,
} from "@open-base/core/work/plan/domain/entities/plan-report.entity"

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
  reported_on: "2027-04-01",
  minutes: 240,
  work: "Built the login screen",
  issues: "",
  action: "record",
  reason: "Daily report",
}

function fake(
  state: {
    latest?: PlanReportSnapshot | null
    replay?: { snapshot: PlanReportSnapshot; revision: number }
    phase?: PlanPhaseSnapshot | null
    recorded?: boolean
    result?: { id: string; revision: number } | ConflictError
  } = {},
) {
  const saved: PlanReportEntity[] = []
  const context = {
    reportsRepository: repositoryFake(PlanReportRepository, {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      hasRecorded: async () => state.recorded ?? false,
      save: async (report: PlanReportEntity) => {
        saved.push(report)
        return (
          state.result ?? {
            id: report.id,
            revision: report.baseRevision + 1,
          }
        )
      },
    }),
    phasesRepository: repositoryFake(PlanPhaseRepository, {
      latest: async () =>
        state.phase === null ? null : { revision: 1, snapshot: state.phase ?? phase },
    }),
  }
  return { context, saved }
}

test("記録は開いている案件の自分が担当する工程に限り、同じ日の二件目を拒否する", async () => {
  const ok = fake()
  expect(
    await new RecordPlanReport(unitContext, ok.context).execute({
      ...command,
      key: crypto.randomUUID(),
      employeeId,
      today: "2027-04-01",
      isProjectOpen: true,
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  const duplicate = fake({ recorded: true })
  expect(
    await new RecordPlanReport(unitContext, duplicate.context).execute({
      ...command,
      key: crypto.randomUUID(),
      employeeId,
      today: "2027-04-01",
      isProjectOpen: true,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_report_duplicate" })
  const closed = fake()
  expect(
    await new RecordPlanReport(unitContext, closed.context).execute({
      ...command,
      key: crypto.randomUUID(),
      employeeId,
      today: "2027-04-01",
      isProjectOpen: false,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_project_unavailable" })
  const missing = fake({ phase: null })
  expect(
    await new RecordPlanReport(unitContext, missing.context).execute({
      ...command,
      key: crypto.randomUUID(),
      employeeId,
      today: "2027-04-01",
      isProjectOpen: true,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_phase_unavailable" })
  const others = fake({ phase: { ...phase, assignee_id: crypto.randomUUID() } })
  expect(
    await new RecordPlanReport(unitContext, others.context).execute({
      ...command,
      key: crypto.randomUUID(),
      employeeId,
      today: "2027-04-01",
      isProjectOpen: true,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_reporter_not_assigned" })
  // 再送は、その後に締めた案件でも保存済みの版を返し、内容が違えば拒否する。
  const stored: PlanReportSnapshot = {
    ...command,
    project_id: phase.project_id,
    reporter_id: employeeId,
    status: "recorded",
  }
  const replay = fake({ replay: { snapshot: stored, revision: 1 } })
  const resend = {
    ...command,
    key: crypto.randomUUID(),
    employeeId,
    today: "2027-04-01",
    isProjectOpen: false,
  }
  expect(await new RecordPlanReport(unitContext, replay.context).execute(resend)).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(
    await new RecordPlanReport(unitContext, replay.context).execute({ ...resend, minutes: 1 }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
})

test("訂正は担当を確かめ直さず、案件が開いていることだけを確かめる", async () => {
  const latest: PlanReportSnapshot = {
    ...command,
    project_id: phase.project_id,
    reporter_id: employeeId,
    status: "recorded",
  }
  const correction = { ...command, expected_revision: 1, action: "correct" as const, minutes: 30 }
  const ok = fake({ latest, phase: { ...phase, assignee_id: null } })
  expect(
    await new RecordPlanReport(unitContext, ok.context).execute({
      ...correction,
      key: crypto.randomUUID(),
      employeeId,
      today: "2027-04-01",
      isProjectOpen: true,
    }),
  ).toEqual({ id: command.id, revision: 2 })
  // 他の人の報告は読めないので、版の競合として拒否する。
  const others = fake({ latest: null })
  expect(
    await new RecordPlanReport(unitContext, others.context).execute({
      ...correction,
      key: crypto.randomUUID(),
      employeeId,
      today: "2027-04-01",
      isProjectOpen: true,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_report_revision_conflict" })
})

test("訂正で工程を移すときは、記録と同じく移す先の担当と同じ日の重複を確かめる", async () => {
  const latest: PlanReportSnapshot = {
    ...command,
    project_id: phase.project_id,
    reporter_id: employeeId,
    status: "recorded",
  }
  const target = { ...phase, id: crypto.randomUUID() }
  const move = {
    ...command,
    expected_revision: 1,
    action: "correct" as const,
    phase_id: target.id,
    reason: "Wrong phase",
  }
  const ok = fake({ latest, phase: target })
  expect(
    await new RecordPlanReport(unitContext, ok.context).execute({
      ...move,
      key: crypto.randomUUID(),
      employeeId,
      today: "2027-04-01",
      isProjectOpen: true,
    }),
  ).toEqual({
    id: command.id,
    revision: 2,
  })
  expect(ok.saved[0]!.phaseId).toBe(target.id)
  const duplicate = fake({ latest, phase: target, recorded: true })
  expect(
    await new RecordPlanReport(unitContext, duplicate.context).execute({
      ...move,
      key: crypto.randomUUID(),
      employeeId,
      today: "2027-04-01",
      isProjectOpen: true,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_report_duplicate" })
  const elsewhere = fake({ latest, phase: { ...target, project_id: crypto.randomUUID() } })
  expect(
    await new RecordPlanReport(unitContext, elsewhere.context).execute({
      ...move,
      key: crypto.randomUUID(),
      employeeId,
      today: "2027-04-01",
      isProjectOpen: true,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_plan_report_transition" })
})
