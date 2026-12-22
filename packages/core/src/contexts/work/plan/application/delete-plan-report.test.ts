import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { PlanReportRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-report.repository"
import { expect, test } from "vitest"
import { DeletePlanReport } from "@open-base/core/work/plan/application/delete-plan-report"
import type { PlanReportSnapshot } from "@open-base/core/work/plan/domain/entities/plan-report.entity"

type PlanReportVersion = Readonly<{
  revision: number
  snapshot: PlanReportSnapshot
}>

const report: PlanReportSnapshot = {
  id: crypto.randomUUID(),
  expected_revision: 1,
  phase_id: crypto.randomUUID(),
  project_id: crypto.randomUUID(),
  reporter_id: crypto.randomUUID(),
  reported_on: "2027-04-01",
  minutes: 240,
  work: "Built the login screen",
  issues: "",
  action: "void",
  reason: "Wrong phase",
  status: "void",
}

function fake(
  state: {
    latest?: PlanReportVersion | null
    result?: { id: string; deleted_revisions: number } | ConflictError
  } = {},
) {
  const deleted: PlanReportVersion[] = []
  const deps = {
    reportsRepository: repositoryFake(PlanReportRepository, {
      latest: async () =>
        state.latest === undefined ? { revision: 2, snapshot: report } : state.latest,
      delete: async (target: PlanReportVersion) => {
        deleted.push(target)
        return state.result ?? { id: target.snapshot.id, deleted_revisions: target.revision }
      },
    }),
  }
  return { deps, deleted }
}

const command = { id: report.id, expected_revision: 2 }

test("作業報告を、取り消したものも含めて読んだ最新の版で消す", async () => {
  const found = fake()
  expect(await new DeletePlanReport(unitContext, found.deps).execute(command)).toEqual({
    id: report.id,
    deleted_revisions: 2,
  })
  expect(found.deleted).toEqual([{ revision: 2, snapshot: report }])
})

test("無い報告、古い版、読んだ後の変更では消さない", async () => {
  const missing = fake({ latest: null })
  expect(await new DeletePlanReport(unitContext, missing.deps).execute(command)).toMatchObject({
    constructor: NotFoundError,
    code: "plan_report_unavailable",
  })
  const stale = fake()
  expect(
    await new DeletePlanReport(unitContext, stale.deps).execute({
      ...command,
      expected_revision: 1,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_report_revision_conflict" })
  for (const item of [missing, stale]) {
    expect(item.deleted).toEqual([])
  }
  const raced = fake({ result: new ConflictError("reference_unavailable") })
  expect(await new DeletePlanReport(unitContext, raced.deps).execute(command)).toMatchObject({
    constructor: ConflictError,
    code: "plan_write_conflict",
  })
})
