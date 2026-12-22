import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { PlanReportRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-report.repository"
import { expect, test } from "vitest"
import { DeletePlanReport } from "@open-base/core/work/plan/application/delete-plan-report"
import type { PlanReportSnapshot } from "@open-base/core/work/plan/domain/entities/plan-report.entity"

type PlanReportVersion = Readonly<{
  revision: number
  snapshot: PlanReportSnapshot
}>

const employeeId = crypto.randomUUID()
const report: PlanReportSnapshot = {
  id: crypto.randomUUID(),
  expected_revision: 1,
  phase_id: crypto.randomUUID(),
  project_id: crypto.randomUUID(),
  reporter_id: employeeId,
  reported_on: "2027-04-01",
  minutes: 240,
  work: "Built the login screen",
  issues: "",
  action: "void",
  reason: "Wrong phase",
  status: "void",
}
const open = fakeWriteEffect({ name: "open" })

function fake(
  state: {
    latest?: PlanReportVersion | null
    open?: boolean
    result?: { id: string; deleted_revisions: number } | ConflictError
  } = {},
) {
  const reads: string[] = []
  const deleted: Array<{ report: PlanReportVersion; references: readonly unknown[] }> = []
  const context = {
    reportsRepository: repositoryFake(PlanReportRepository, {
      latest: async (_id: string, reader: string) => {
        reads.push(reader)
        return state.latest === undefined ? { revision: 2, snapshot: report } : state.latest
      },
      delete: async (target: PlanReportVersion, references: readonly object[]) => {
        deleted.push({ report: target, references })
        return state.result ?? { id: target.snapshot.id, deleted_revisions: target.revision }
      },
    }),
  }
  const preparation = {
    employeeId,
    isOpenProject: async () => state.open ?? true,
    requireOpenProject: () => open,
  }
  return { context, preparation, reads, deleted }
}

const command = { id: report.id, expected_revision: 2 }

test("報告した本人の作業報告を、取り消したものも含めて読んだ最新の版で消す", async () => {
  const ok = fake()
  expect(
    await new DeletePlanReport(unitContext, { ...ok.context, ...ok.preparation }).execute(command),
  ).toEqual({
    id: report.id,
    deleted_revisions: 2,
  })
  // 読むのは本人の報告に限る。
  expect(ok.reads).toEqual([employeeId])
  expect(ok.deleted[0]!.references).toEqual([open])
})

test("他の人の報告、古い版、締めた案件、読んだ後の変更では消さない", async () => {
  const others = fake({ latest: null })
  expect(
    await new DeletePlanReport(unitContext, {
      ...others.context,
      ...others.preparation,
    }).execute(command),
  ).toMatchObject({ constructor: NotFoundError, code: "plan_report_unavailable" })
  const stale = fake()
  expect(
    await new DeletePlanReport(unitContext, {
      ...stale.context,
      ...stale.preparation,
    }).execute({
      ...command,
      expected_revision: 1,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_report_revision_conflict" })
  const closed = fake({ open: false })
  expect(
    await new DeletePlanReport(unitContext, {
      ...closed.context,
      ...closed.preparation,
    }).execute(command),
  ).toMatchObject({ constructor: ConflictError, code: "plan_project_unavailable" })
  for (const item of [others, stale, closed]) expect(item.deleted).toEqual([])
  const raced = fake({ result: new ConflictError("reference_unavailable") })
  expect(
    await new DeletePlanReport(unitContext, {
      ...raced.context,
      ...raced.preparation,
    }).execute(command),
  ).toMatchObject({ constructor: ConflictError, code: "plan_write_conflict" })
})
