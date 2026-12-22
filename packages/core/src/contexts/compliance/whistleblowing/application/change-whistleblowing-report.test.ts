import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { WhistleblowingReportRevisionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"
import {
  type WhistleblowingStatus,
  type WhistleblowingReportRevision,
} from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-report-revision.value"
import { type WhistleblowingKind } from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-submission.value"
import { expect, test } from "vitest"
import { ChangeWhistleblowingReport } from "@open-base/core/compliance/whistleblowing/application/change-whistleblowing-report"
import {
  handlerAccess,
  guardOf,
} from "@open-base/core/compliance/whistleblowing/test/application.test-support"
import type { WhistleblowingReportRevisionEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-report-revision.entity"
import {
  reportId,
  failureOf,
} from "@open-base/core/compliance/whistleblowing/test/whistleblowing.test-support"

type WhistleblowingReportState = Readonly<{
  kind: WhistleblowingKind
  status: WhistleblowingStatus
  revision: number
}>

const revision: WhistleblowingReportRevision = {
  id: reportId,
  expected_revision: 0,
  status: "investigating",
  outcome: null,
  reason: "Started the investigation.",
}

function fake(
  state: {
    current?: WhistleblowingReportState | null
    replay?: { snapshot: WhistleblowingReportRevision; revision: number }
  } = {},
) {
  const saved: Array<readonly object[]> = []
  const reports = {
    load: async () => state.replay ?? null,
    readState: async () =>
      state.current === undefined
        ? { kind: "public_interest" as const, status: "received" as const, revision: 0 }
        : state.current,
    requireRevision: (id: string, value: number) => guardOf(`${id}:${value}`),
    save: async (
      entity: WhistleblowingReportRevisionEntity,
      _key: string,
      references: readonly object[],
    ) => {
      saved.push(references)
      return { id: entity.id, revision: entity.baseRevision + 1 }
    },
  }
  return {
    context: {
      access: handlerAccess,
      reportsRepository: repositoryFake(WhistleblowingReportRevisionRepository, reports),
    },
    saved,
  }
}

const human = { decidedByHuman: true }

test("担当者は読んだ版を同じバッチで確かめて通報の版を足す", async () => {
  const { context, saved } = fake()
  expect(
    await new ChangeWhistleblowingReport(unitContext, context).execute({
      ...revision,
      key: "key",
      context: human,
    }),
  ).toEqual({
    id: reportId,
    revision: 1,
  })
  expect(saved).toEqual([[guardOf(`${reportId}:0`)]])
})

test("受け持たない種類と無い通報は見つからないとし、古い版と人でない要求は拒否する", async () => {
  expect(
    failureOf(
      await new ChangeWhistleblowingReport(unitContext, fake({ current: null }).context).execute({
        ...revision,
        key: "key",
        context: human,
      }),
    ),
  ).toEqual([NotFoundError, "whistleblowing_report_not_found"])
  expect(
    failureOf(
      await new ChangeWhistleblowingReport(
        unitContext,
        fake({ current: { kind: "other", status: "investigating", revision: 1 } }).context,
      ).execute({ ...revision, key: "key", context: human }),
    ),
  ).toEqual([ConflictError, "catalog_write_conflict"])
  expect(
    failureOf(
      await new ChangeWhistleblowingReport(unitContext, fake().context).execute({
        ...revision,
        key: "key",
        context: {
          decidedByHuman: false,
        },
      }),
    ),
  ).toEqual([ForbiddenError, "whistleblowing_human_handler_required"])
  const replayed = fake({ replay: { snapshot: revision, revision: 1 } })
  expect(
    await new ChangeWhistleblowingReport(unitContext, replayed.context).execute({
      ...revision,
      key: "key",
      context: human,
    }),
  ).toEqual({
    id: reportId,
    revision: 1,
  })
  expect(
    failureOf(
      await new ChangeWhistleblowingReport(unitContext, replayed.context).execute({
        ...revision,
        reason: "Other",
        key: "key",
        context: human,
      }),
    ),
  ).toEqual([ConflictError, "idempotency_key_reused"])
})

test("理由を開けないか暗号化できなければ、書かずに失敗を返す", async () => {
  const unavailable = new UnavailableError("unavailable", "whistleblowing_content_unavailable")
  const { context } = fake()
  type Reports = ConstructorParameters<typeof ChangeWhistleblowingReport>[1]["reportsRepository"]
  const failing = (patch: Partial<Reports>) => ({
    ...context,
    reportsRepository: repositoryFake(
      WhistleblowingReportRevisionRepository,
      patch,
      context.reportsRepository,
    ),
  })
  expect(
    failureOf(
      await new ChangeWhistleblowingReport(
        unitContext,
        failing({ load: async () => unavailable }),
      ).execute({
        ...revision,
        key: "key",
        context: human,
      }),
    ),
  ).toEqual([UnavailableError, "whistleblowing_content_unavailable"])
  // 通報の中身を今の鍵で開けなければ、鍵が違うとして版を足さない。
  expect(
    failureOf(
      await new ChangeWhistleblowingReport(
        unitContext,
        failing({ readState: async () => unavailable }),
      ).execute({
        ...revision,
        key: "key",
        context: human,
      }),
    ),
  ).toEqual([UnavailableError, "whistleblowing_content_unavailable"])
  expect(
    failureOf(
      await new ChangeWhistleblowingReport(
        unitContext,
        failing({ save: async () => new UnavailableError("whistleblowing_content_unavailable") }),
      ).execute({ ...revision, key: "key", context: human }),
    ),
  ).toEqual([UnavailableError, "whistleblowing_content_unavailable"])
})
