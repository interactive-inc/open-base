import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import { WhistleblowingDesignationReadAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-designation-read.adapter"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { WhistleblowingReportRevisionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"
import { WhistleblowingExclusionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-exclusion.repository"
import { type WhistleblowingExclusionValue } from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-exclusion.value"
import { type WhistleblowingStatus } from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-report-revision.value"
import { type WhistleblowingKind } from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-submission.value"
import { expect, test } from "vitest"
import { RecordWhistleblowingExclusion } from "@open-base/core/compliance/whistleblowing/application/record-whistleblowing-exclusion"
import {
  handlerOf,
  testSealer,
} from "@open-base/core/compliance/whistleblowing/test/application.test-support"
import type { WhistleblowingExclusionEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-exclusion.entity"
import {
  designationOf,
  designee,
  proposer,
  reportId,
  failureOf,
} from "@open-base/core/compliance/whistleblowing/test/whistleblowing.test-support"

type WhistleblowingReportState = Readonly<{
  kind: WhistleblowingKind
  status: WhistleblowingStatus
  revision: number
}>

const exclusion: Readonly<WhistleblowingExclusionValue> = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  expected_revision: 0,
  report_id: reportId,
  employee_id: designee,
  basis: "recorded",
  status: "excluded",
  reason: "Close relation to the matter.",
}

const human = { handler: handlerOf(proposer), decidedByHuman: true }

function fake(
  state: {
    report?: WhistleblowingReportState | null
    current?: { snapshot: Readonly<WhistleblowingExclusionValue>; revision: number } | null
    replay?: { snapshot: Readonly<WhistleblowingExclusionValue>; revision: number }
    open?: boolean
  } = {},
) {
  const saved: WhistleblowingExclusionEntity[] = []
  const designated: string[] = []
  const context = {
    contents: testSealer,
    reportsRepository: repositoryFake(WhistleblowingReportRevisionRepository, {
      readState: async () =>
        state.report === undefined
          ? { kind: "public_interest" as const, status: "received" as const, revision: 0 }
          : state.report,
    }),
    exclusionsRepository: repositoryFake(WhistleblowingExclusionRepository, {
      load: async () => ({ replay: state.replay ?? null, current: state.current ?? null }),
      hasOpen: async () => state.open ?? false,
      save: async (entity: WhistleblowingExclusionEntity) => {
        saved.push(entity)
        return { id: entity.id, revision: entity.baseRevision + 1 }
      },
    }),
  }
  const dependencies = {
    designationReadAdapter: repositoryFake(WhistleblowingDesignationReadAdapter, {
      latestFor: async (employeeId) => {
        designated.push(employeeId)
        return [designationOf()]
      },
    }),
  }
  return { context, dependencies, saved, designated }
}

test("ほかの担当者を外し、読んだ版を渡して保存する", async () => {
  const { context, dependencies, saved, designated } = fake()
  expect(
    await new RecordWhistleblowingExclusion(unitContext, { ...context, ...dependencies }).execute({
      ...exclusion,
      key: "key",
      ...human,
    }),
  ).toEqual({
    id: exclusion.id,
    revision: 1,
  })
  expect(saved.map((entity) => entity.baseRevision)).toEqual([0])
  expect(designated).toEqual([designee])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const replay = { snapshot: exclusion, revision: 1 }
  expect(
    await new RecordWhistleblowingExclusion(unitContext, {
      ...fake({ replay }).context,
      ...fake().dependencies,
    }).execute({ ...exclusion, key: "key", ...human }),
  ).toEqual({ id: exclusion.id, revision: 1 })
  expect(
    failureOf(
      await new RecordWhistleblowingExclusion(unitContext, {
        ...fake({ replay }).context,
        ...fake().dependencies,
      }).execute({ ...exclusion, reason: "Other.", key: "key", ...human }),
    ),
  ).toEqual([ConflictError, "idempotency_key_reused"])
})

test("見つからない通報、古い版、外したままの記録、別の通報の記録は拒否する", async () => {
  const { dependencies } = fake()
  expect(
    failureOf(
      await new RecordWhistleblowingExclusion(unitContext, {
        ...fake({ report: null }).context,
        ...dependencies,
      }).execute({ ...exclusion, key: "key", ...human }),
    ),
  ).toEqual([NotFoundError, "whistleblowing_report_not_found"])
  expect(
    failureOf(
      await new RecordWhistleblowingExclusion(unitContext, {
        ...fake({ current: { snapshot: exclusion, revision: 1 } }).context,
        ...dependencies,
      }).execute({ ...exclusion, key: "key", ...human }),
    ),
  ).toEqual([ConflictError, "catalog_write_conflict"])
  expect(
    failureOf(
      await new RecordWhistleblowingExclusion(unitContext, {
        ...fake({ open: true }).context,
        ...dependencies,
      }).execute({ ...exclusion, key: "key", ...human }),
    ),
  ).toEqual([ConflictError, "whistleblowing_exclusion_exists"])
  expect(
    failureOf(
      await new RecordWhistleblowingExclusion(unitContext, {
        ...fake({
          current: {
            snapshot: { ...exclusion, report_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" },
            revision: 1,
          },
        }).context,
        ...dependencies,
      }).execute({ ...exclusion, expected_revision: 1, status: "lifted", key: "key", ...human }),
    ),
  ).toEqual([ConflictError, "whistleblowing_exclusion_content_fixed"])
})

test("取り消しは外された本人には許さず、ほかの担当者には許す", async () => {
  const current = { snapshot: exclusion, revision: 1 }
  const lifted = { ...exclusion, expected_revision: 1, status: "lifted" as const }
  const { context, dependencies } = fake({ current })
  expect(
    failureOf(
      await new RecordWhistleblowingExclusion(unitContext, {
        ...context,
        ...dependencies,
      }).execute({ ...lifted, key: "key", ...human, handler: handlerOf(designee) }),
    ),
  ).toEqual([ForbiddenError, "whistleblowing_exclusion_self_lift"])
  expect(
    await new RecordWhistleblowingExclusion(unitContext, { ...context, ...dependencies }).execute({
      ...lifted,
      key: "key",
      ...human,
    }),
  ).toEqual({
    id: exclusion.id,
    revision: 2,
  })
})

test("理由を開けないか暗号化できなければ、書かずに失敗を返す", async () => {
  const unavailable = new UnavailableError("unavailable", "whistleblowing_content_unavailable")
  const { context, dependencies, saved } = fake()
  type Exclusions = ConstructorParameters<
    typeof RecordWhistleblowingExclusion
  >[1]["exclusionsRepository"]
  const failing = (patch: Partial<Exclusions>) => ({
    ...context,
    exclusionsRepository: repositoryFake(
      WhistleblowingExclusionRepository,
      patch,
      context.exclusionsRepository,
    ),
  })
  expect(
    failureOf(
      await new RecordWhistleblowingExclusion(unitContext, {
        ...failing({ load: async () => unavailable }),
        ...dependencies,
      }).execute({ ...exclusion, key: "key", ...human }),
    ),
  ).toEqual([UnavailableError, "whistleblowing_content_unavailable"])
  expect(
    failureOf(
      await new RecordWhistleblowingExclusion(unitContext, {
        ...context,
        reportsRepository: repositoryFake(WhistleblowingReportRevisionRepository, {
          readState: async () => unavailable,
        }),
        ...dependencies,
      }).execute({ ...exclusion, key: "key", ...human }),
    ),
  ).toEqual([UnavailableError, "whistleblowing_content_unavailable"])
  expect(saved).toEqual([])
  expect(
    failureOf(
      await new RecordWhistleblowingExclusion(unitContext, {
        ...failing({
          save: async () => new UnavailableError("whistleblowing_content_unavailable"),
        }),
        ...dependencies,
      }).execute({ ...exclusion, key: "key", ...human }),
    ),
  ).toEqual([UnavailableError, "whistleblowing_content_unavailable"])
})
