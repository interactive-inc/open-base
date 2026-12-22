import { ConflictError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { FixedAssetRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset.repository"
import { expect, test } from "vitest"
import { RecordFixedAsset } from "@open-base/core/accounting/fixed-asset/application/record-fixed-asset"
import { ReadJournalDateClosure } from "@open-base/core/accounting/journal/interface/queries/read-journal-date-closure"
import { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import {
  type FixedAssetSnapshot,
  FixedAssetEntity,
} from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset.entity"
import type { FixedAssetChangeValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-change.value"
import type { DepreciationState } from "@open-base/core/accounting/fixed-asset/lib/depreciation/compute-depreciation"
import {
  approvalFor,
  approver,
  assetOf,
  contextOf,
  fiscal2027,
  requester,
  snapshotOf,
} from "@open-base/core/accounting/fixed-asset/test/fixed-asset.test-support"

/** 承認と期間の照合が返す文。ユースケースは使わない。 */
const unusedGuard = fakeWriteEffect({ name: "guard" })
const recordedAt = "2027-04-20T00:00:00.000Z"
const unitId = crypto.randomUUID()
const entryId = crypto.randomUUID()
const accounts = {
  depreciation: crypto.randomUUID(),
  accumulated: crypto.randomUUID(),
  asset: crypto.randomUUID(),
  proceeds: crypto.randomUUID(),
  gain: crypto.randomUUID(),
  loss: crypto.randomUUID(),
}
const inputs = {
  accountId: approver,
  procedure: "fixed_asset_review@1",
  at: new Date("2027-04-22T00:00:00.000Z"),
  thresholdYen: 500000,
  isOrganizationUnitActive: true,
  journal: { entryId, accounts },
}

function fake(state: {
  latest?: FixedAssetSnapshot | null
  replay?: { snapshot: FixedAssetSnapshot; revision: number }
  last?: DepreciationState | null
  closed?: boolean
  smeUsed?: number
}) {
  const saved: Array<{
    asset: FixedAssetEntity
    entry: Parameters<FixedAssetRepository["save"]>[2]
  }> = []
  const calls: string[] = []
  const context = {
    fixedAssetRepository: repositoryFake(FixedAssetRepository, {
      load: async () => ({
        replay: state.replay ?? null,
        latest: state.latest ?? null,
        recordedAt: state.latest ? recordedAt : null,
      }),
      lastDepreciation: async () => {
        calls.push("last")
        return state.last ?? null
      },
      smeUsage: async () => {
        calls.push("sme")
        return state.smeUsed ?? 0
      },
      save: async (
        asset: FixedAssetEntity,
        _key: string,
        entry: Parameters<FixedAssetRepository["save"]>[2],
      ) => {
        saved.push({ asset, entry })
        return { id: asset.id, revision: asset.expectedRevision + 1 }
      },
    }),
  }
  const preparation = {
    approval: repositoryFake(VerifyApprovedSubmission, {
      execute: async (props) => {
        calls.push(`authorize:${props.number}:${props.author}:${props.submittedAt}`)
        const payload = state.latest && FixedAssetEntity.approvalPayloadOf(state.latest)
        if (!payload) {
          throw new Error("no payload")
        }
        return { approval: approvalFor(payload, { number: props.number }), guard: unusedGuard }
      },
    }),
    readJournalDateClosure: repositoryFake(ReadJournalDateClosure, {
      execute: async (props) => {
        calls.push(`period:${props.date}`)
        return {
          closed_periods: state.closed ? [crypto.randomUUID()] : [],
          guard: unusedGuard,
        }
      },
    }),
  }
  return { context, preparation, saved, calls }
}

const next = (
  snapshot: FixedAssetSnapshot,
  extra: Partial<FixedAssetChangeValue>,
): Readonly<FixedAssetChangeValue> => ({
  ...FixedAssetEntity.commandOf(snapshot),
  expected_revision: snapshot.expected_revision + 1,
  ...extra,
})

test("基準未満の登録は承認を求めずに保存する", async () => {
  const { context, preparation, saved, calls } = fake({})
  const command = assetOf({ acquisition_cost_yen: 400000, organization_unit_id: unitId })
  expect(
    await new RecordFixedAsset(unitContext, { ...context, ...preparation }).execute({
      ...command,
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(calls).toEqual([])
  expect(saved[0]?.entry).toBeNull()
  expect(saved[0]?.asset.requestedBy).toBe(approver)
})

test("基準以上の登録は承認を求め、今日ない組織の単位では保存しない", async () => {
  const large = fake({})
  expect(
    await new RecordFixedAsset(unitContext, {
      ...large.context,
      ...large.preparation,
    }).execute({
      ...assetOf(),
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_approval_required" })
  expect(large.saved).toEqual([])
  const closed = fake({})
  expect(
    await new RecordFixedAsset(unitContext, {
      ...closed.context,
      ...closed.preparation,
    }).execute({
      ...assetOf({ organization_unit_id: unitId }),
      ...inputs,
      isOrganizationUnitActive: false,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_organization_unavailable" })
})

test("登録は下書きを記録した人と下書きの版の時刻で承認を確かめる", async () => {
  const latest = snapshotOf(null, assetOf({ change: { type: "drafted" } }))
  const { context, preparation, saved, calls } = fake({ latest })
  const command = next(latest, { change: { type: "registered", application_number: 7 } })
  expect(
    await new RecordFixedAsset(unitContext, { ...context, ...preparation }).execute({
      ...command,
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 2,
  })
  expect(calls).toEqual([`authorize:7:${requester}:${recordedAt}`])
  expect(saved[0]?.entry).toBeNull()
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否し、版が古ければ競合にする", async () => {
  const snapshot = snapshotOf(
    null,
    assetOf({ acquisition_cost_yen: 400000 }),
    contextOf({ thresholdYen: 500000 }),
  )
  const replay = fake({ replay: { snapshot, revision: 1 } })
  const command = FixedAssetEntity.commandOf(snapshot)
  expect(
    await new RecordFixedAsset(unitContext, {
      ...replay.context,
      ...replay.preparation,
    }).execute({
      ...command,
      ...inputs,
      key: "key",
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(
    await new RecordFixedAsset(unitContext, {
      ...replay.context,
      ...replay.preparation,
    }).execute({
      ...command,
      name: "Other",
      ...inputs,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(replay.saved).toEqual([])
  const stale = fake({ latest: snapshot })
  expect(
    await new RecordFixedAsset(unitContext, {
      ...stale.context,
      ...stale.preparation,
    }).execute({
      ...command,
      ...inputs,
      key: "other",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_revision_conflict" })
})

const disposal = {
  kind: "sold" as const,
  on: "2027-12-10",
  fiscal_year: fiscal2027,
  proceeds_yen: 900000,
  reason: "Sold to a buyer",
}

function requested() {
  const asset = snapshotOf(null, assetOf())
  return snapshotOf(asset, next(asset, { disposal, change: { type: "disposal_requested" } }))
}

test("除却と売却の記録は締めていない期間を確かめ、除却の月までの償却と仕訳の下書きを渡して保存する", async () => {
  const latest = requested()
  const { context, preparation, saved, calls } = fake({ latest })
  const command = next(latest, { change: { type: "disposed", application_number: 9 } })
  expect(
    await new RecordFixedAsset(unitContext, { ...context, ...preparation }).execute({
      ...command,
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 3,
  })
  expect(calls).toEqual([`authorize:9:${requester}:${recordedAt}`, "last", "period:2027-12-10"])
  expect(saved[0]?.asset.disposalResult?.journal_entry).toEqual({
    id: entryId,
    revision: 1,
  })
  expect(saved[0]?.entry).toMatchObject({
    id: entryId,
    source: { context: "fixed_asset_disposal", record_id: command.id, revision: 3 },
  })
})

test("締めた期間の除却は記録せず、仕訳の勘定科目が無ければ下書きを作らない", async () => {
  const latest = requested()
  const command = next(latest, { change: { type: "disposed", application_number: 9 } })
  const closed = fake({ latest, closed: true })
  expect(
    await new RecordFixedAsset(unitContext, {
      ...closed.context,
      ...closed.preparation,
    }).execute({
      ...command,
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_period_closed" })
  expect(closed.saved).toEqual([])
  const plain = fake({ latest })
  await new RecordFixedAsset(unitContext, {
    ...plain.context,
    ...plain.preparation,
  }).execute({
    ...command,
    ...inputs,
    journal: null,
    key: crypto.randomUUID(),
  })
  expect(plain.saved[0]?.entry).toBeNull()
  expect(plain.saved[0]?.asset.disposalResult?.journal_entry).toBeNull()
})

test("特例の資産の除却は事業年度の合計を読み、上限を超えれば保存しない", async () => {
  const asset = snapshotOf(
    null,
    assetOf({ method: "immediate_sme", useful_life_years: null, acquisition_cost_yen: 350000 }),
  )
  const latest = snapshotOf(
    asset,
    next(asset, {
      disposal: { ...disposal, proceeds_yen: 0 },
      change: { type: "disposal_requested" },
    }),
  )
  const { context, preparation, saved, calls } = fake({ latest, smeUsed: 100000 })
  const command = next(latest, { change: { type: "disposed", application_number: 9 } })
  await new RecordFixedAsset(unitContext, { ...context, ...preparation }).execute({
    ...command,
    ...inputs,
    key: crypto.randomUUID(),
  })
  expect(calls).toContain("sme")
  expect(saved).toHaveLength(1)
  const over = fake({ latest, smeUsed: 2700000 })
  expect(
    await new RecordFixedAsset(unitContext, { ...over.context, ...over.preparation }).execute({
      ...command,
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError })
  expect(over.saved).toEqual([])
})
