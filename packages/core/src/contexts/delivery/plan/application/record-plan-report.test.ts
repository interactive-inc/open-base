import { ConflictError } from "@open-base/core/lib/errors"
import { PlanReportChangeValue } from "@open-base/core/delivery/plan/domain/values/plan-report-change.value"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { PlanReportRepository } from "@open-base/core/delivery/plan/infrastructure/repositories/plan-report.repository"
import { PlanPhaseRepository } from "@open-base/core/delivery/plan/infrastructure/repositories/plan-phase.repository"
import { expect, test } from "vitest"
import { RecordPlanReport } from "@open-base/core/delivery/plan/application/record-plan-report"
import { PlanPhaseChangeValue } from "@open-base/core/delivery/plan/domain/values/plan-phase-change.value"
import { PlanPhaseEntity } from "@open-base/core/delivery/plan/domain/entities/plan-phase.entity"
import { PlanReportEntity } from "@open-base/core/delivery/plan/domain/entities/plan-report.entity"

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
  reported_on: "2027-04-01",
  minutes: 240,
  work: "Built the login screen",
  issues: "",
  action: "record",
  reason: "Daily report",
}

function fake(
  state: {
    latest?: PlanReportEntity | null
    replay?: PlanReportEntity
    phase?: PlanPhaseEntity | null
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
            revision: report.revision,
          }
        )
      },
    }),
    phasesRepository: repositoryFake(PlanPhaseRepository, {
      latest: async () => (state.phase === null ? null : (state.phase ?? phase)),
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
  const others = fake({ phase: phaseOf({ assignee_id: crypto.randomUUID() }) })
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
  const stored = new PlanReportEntity({
    version: new PlanReportChangeValue(command),
    projectId: phase.version.project_id,
    reporterId: employeeId,
  })
  const replay = fake({ replay: stored })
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
  const latest = new PlanReportEntity({
    version: new PlanReportChangeValue(command),
    projectId: phase.version.project_id,
    reporterId: employeeId,
  })
  const correction = { ...command, expected_revision: 1, action: "correct" as const, minutes: 30 }
  const ok = fake({ latest, phase: phaseOf({ assignee_id: null }) })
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
  const latest = new PlanReportEntity({
    version: new PlanReportChangeValue(command),
    projectId: phase.version.project_id,
    reporterId: employeeId,
  })
  const target = phaseOf({ id: crypto.randomUUID() })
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
  expect(ok.saved[0]!.version.phase_id).toBe(target.id)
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
  const elsewhere = fake({
    latest,
    phase: phaseOf({ id: target.id, project_id: crypto.randomUUID() }),
  })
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
