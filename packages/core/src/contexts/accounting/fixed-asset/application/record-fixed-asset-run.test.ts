import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { FixedAssetRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset.repository"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { FixedAssetRunRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset-run.repository"
import { expect, test } from "vitest"
import { RecordFixedAssetRun } from "@open-base/core/accounting/fixed-asset/application/record-fixed-asset-run"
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

const entryId = crypto.randomUUID()
const accounts = {
  depreciation: crypto.randomUUID(),
  accumulated: crypto.randomUUID(),
  asset: crypto.randomUUID(),
  proceeds: crypto.randomUUID(),
  gain: crypto.randomUUID(),
  loss: crypto.randomUUID(),
}
const journal = { entryId, accounts }

const candidate = (extra: Parameters<typeof assetOf>[0] = {}): FixedAssetRunCandidate => ({
  snapshot: snapshotOf(null, assetOf(extra)),
  revision: 1,
  last: null,
})

function fake(state: {
  candidates?: FixedAssetRunCandidate[]
  replay?: { snapshot: FixedAssetRunSnapshot; revision: number }
  latest?: FixedAssetRunSnapshot
}) {
  const saved: Array<{
    run: FixedAssetRunEntity
    entry: Parameters<FixedAssetRunRepository["save"]>[2]
  }> = []
  const calls: string[] = []
  const context = {
    fixedAssetRunRepository: repositoryFake(FixedAssetRunRepository, {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      save: async (
        run: FixedAssetRunEntity,
        _key: string,
        entry: Parameters<FixedAssetRunRepository["save"]>[2],
      ) => {
        saved.push({ run, entry })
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
    }),
  }
  return { context, saved, calls }
}

test("締めていない期間の候補を記録し、仕訳の下書きを渡して保存する", async () => {
  const { context, saved, calls } = fake({ candidates: [candidate()] })
  const command = runOf()
  expect(
    await new RecordFixedAssetRun(unitContext, context).execute({
      ...command,
      isPeriodClosed: false,
      journal,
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
  expect(calls).toEqual(["candidates:2027-09:201"])
  expect(saved[0]?.entry).toMatchObject({ id: entryId })
})

test("特例の資産があれば事業年度の合計を読む", async () => {
  const desk = candidate({
    method: "immediate_sme",
    useful_life_years: null,
    acquisition_cost_yen: 350000,
  })
  const { context, saved, calls } = fake({ candidates: [desk] })
  await new RecordFixedAssetRun(unitContext, context).execute({
    ...runOf(),
    isPeriodClosed: false,
    journal,
    key: "key",
  })
  expect(calls).toEqual(["candidates:2027-09:201", "sme"])
  expect(saved).toHaveLength(1)
})

test("締めた期間と記録する資産の無い期間は記録しない", async () => {
  const closed = fake({ candidates: [candidate()] })
  expect(
    await new RecordFixedAssetRun(unitContext, closed.context).execute({
      ...runOf(),
      isPeriodClosed: true,
      journal,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_period_closed" })
  const empty = fake({})
  expect(
    await new RecordFixedAssetRun(unitContext, empty.context).execute({
      ...runOf(),
      isPeriodClosed: false,
      journal,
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
    await new RecordFixedAssetRun(unitContext, replay.context).execute({
      ...command,
      isPeriodClosed: false,
      journal,
      key: "key",
    }),
  ).toMatchObject({
    id: command.id,
    revision: 1,
    total_yen: 100000,
  })
  expect(
    await new RecordFixedAssetRun(unitContext, replay.context).execute({
      ...command,
      through_month: "2027-10",
      isPeriodClosed: false,
      journal,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  const conflict = fake({ latest: planned.toSnapshot() })
  expect(
    await new RecordFixedAssetRun(unitContext, conflict.context).execute({
      ...command,
      isPeriodClosed: false,
      journal,
      key: "other",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_run_revision_conflict" })
  expect(replay.calls).toEqual([])
})
