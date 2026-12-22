import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { FixedAssetRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset.repository"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { FixedAssetRunRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset-run.repository"
import { expect, test } from "vitest"
import {
  RecordFixedAssetRun,
  type FixedAssetRunReferences,
} from "@open-base/core/accounting/fixed-asset/application/record-fixed-asset-run"
import {
  FixedAssetRunEntity,
  type FixedAssetRunCandidate,
  type FixedAssetRunSnapshot,
} from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset-run.entity"
import {
  assetOf,
  runOf,
  snapshotOf,
} from "@open-base/core/accounting/fixed-asset/test/fixed-asset.test-support"

const periodGuard = fakeWriteEffect({ name: "period" })
const smeGuard = fakeWriteEffect({ name: "sme" })
const journalStatement = fakeWriteEffect({ name: "journal" })
const entryId = crypto.randomUUID()

const candidate = (extra: Parameters<typeof assetOf>[0] = {}): FixedAssetRunCandidate => ({
  snapshot: snapshotOf(null, assetOf(extra)),
  revision: 1,
  last: null,
})

function fake(state: {
  candidates?: FixedAssetRunCandidate[]
  replay?: { snapshot: FixedAssetRunSnapshot; revision: number }
  latest?: FixedAssetRunSnapshot
  closed?: boolean
}) {
  const saved: Array<{ run: FixedAssetRunEntity; references: readonly object[] }> = []
  const calls: string[] = []
  const context = {
    fixedAssetRunRepository: repositoryFake(FixedAssetRunRepository, {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      save: async (run: FixedAssetRunEntity, _key: string, references: readonly object[]) => {
        saved.push({ run, references })
        return { id: run.id, revision: 1 }
      },
    }),
    fixedAssetRepository: repositoryFake(FixedAssetRepository, {
      candidates: async (through: string, limit: number) => {
        calls.push(`candidates:${through}:${limit}`)
        return state.candidates ?? []
      },
      smeUsage: async () => {
        calls.push("sme")
        return 0
      },
      smeGuard: (_year: unknown, adding: number, cap: number) => {
        calls.push(`sme-guard:${adding}:${cap}`)
        return smeGuard
      },
    }),
  }
  const preparation: FixedAssetRunReferences<WriteEffect> = {
    openPeriod: async (date) => {
      calls.push(`period:${date}`)
      return state.closed ? "closed" : periodGuard
    },
    journal: { entryId, open: async () => [journalStatement] },
  }
  return { context, preparation, saved, calls }
}

test("締めていない期間の候補を記録し、期間の検査と仕訳の下書きを同じバッチに並べる", async () => {
  const { context, preparation, saved, calls } = fake({ candidates: [candidate()] })
  const command = runOf()
  expect(
    await new RecordFixedAssetRun(unitContext, { ...context, ...preparation }).execute({
      ...command,
      key: "key",
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
    lines: 1,
    total_yen: 100000,
    journal_entry: { id: entryId, revision: 1 },
    remaining: false,
  })
  expect(calls).toEqual(["period:2027-09-30", "candidates:2027-09:201"])
  expect(saved[0]?.references).toEqual([periodGuard, journalStatement])
})

test("特例の資産があれば事業年度の合計を読み、上限の検査を並べる", async () => {
  const desk = candidate({
    method: "immediate_sme",
    useful_life_years: null,
    acquisition_cost_yen: 350000,
  })
  const { context, preparation, saved, calls } = fake({ candidates: [desk] })
  await new RecordFixedAssetRun(unitContext, { ...context, ...preparation }).execute({
    ...runOf(),
    key: "key",
  })
  expect(calls).toEqual([
    "period:2027-09-30",
    "candidates:2027-09:201",
    "sme",
    "sme-guard:350000:3000000",
  ])
  expect(saved[0]?.references).toEqual([periodGuard, smeGuard, journalStatement])
})

test("締めた期間と記録する資産の無い期間は記録しない", async () => {
  const closed = fake({ candidates: [candidate()], closed: true })
  expect(
    await new RecordFixedAssetRun(unitContext, {
      ...closed.context,
      ...closed.preparation,
    }).execute({
      ...runOf(),
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_period_closed" })
  const empty = fake({})
  expect(
    await new RecordFixedAssetRun(unitContext, {
      ...empty.context,
      ...empty.preparation,
    }).execute({
      ...runOf(),
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_run_empty" })
  expect([...closed.saved, ...empty.saved]).toEqual([])
})

test("同じ冪等キーの再送は保存済みの要約を返し、内容が違えば拒否し、同じ識別子の記録は競合にする", async () => {
  const command = runOf()
  const planned = FixedAssetRunEntity.plan(command, [candidate()], {
    journalEntryId: null,
    smeUsedYen: 0,
    remaining: false,
  })
  if (planned instanceof ApplicationError) {
    throw planned
  }
  const replay = fake({
    replay: { snapshot: planned.toSnapshot(), revision: 1 },
  })
  expect(
    await new RecordFixedAssetRun(unitContext, {
      ...replay.context,
      ...replay.preparation,
    }).execute({
      ...command,
      key: "key",
    }),
  ).toMatchObject({
    id: command.id,
    revision: 1,
    total_yen: 100000,
  })
  expect(
    await new RecordFixedAssetRun(unitContext, {
      ...replay.context,
      ...replay.preparation,
    }).execute({
      ...command,
      through_month: "2027-10",
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  const conflict = fake({ latest: planned.toSnapshot() })
  expect(
    await new RecordFixedAssetRun(unitContext, {
      ...conflict.context,
      ...conflict.preparation,
    }).execute({ ...command, key: "other" }),
  ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_run_revision_conflict" })
  expect(replay.calls).toEqual([])
})
