import { ConflictError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { FixedAssetRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset.repository"
import { expect, test } from "vitest"
import {
  RecordFixedAsset,
  type FixedAssetReferences,
} from "@open-base/core/accounting/fixed-asset/application/record-fixed-asset"
import {
  type FixedAssetSnapshot,
  FixedAssetEntity,
} from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset.entity"
import type { FixedAssetChangeValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-change.value"
import type { DepreciationState } from "@open-base/core/accounting/fixed-asset/lib/depreciation/compute-depreciation"
import type { FixedAssetJournalDraft } from "@open-base/core/accounting/fixed-asset/lib/depreciation-line-rules"
import {
  approvalFor,
  approver,
  assetOf,
  contextOf,
  fiscal2027,
  requester,
  snapshotOf,
} from "@open-base/core/accounting/fixed-asset/test/fixed-asset.test-support"

const approvalGuard = fakeWriteEffect({ name: "approval" })
const periodGuard = fakeWriteEffect({ name: "period" })
const smeGuard = fakeWriteEffect({ name: "sme" })
const journalStatement = fakeWriteEffect({ name: "journal" })
const recordedAt = "2027-04-20T00:00:00.000Z"
const unitId = crypto.randomUUID()
const entryId = crypto.randomUUID()

function fake(state: {
  latest?: FixedAssetSnapshot | null
  replay?: { snapshot: FixedAssetSnapshot; revision: number }
  last?: DepreciationState | null
  unit?: boolean
  closed?: boolean
  journal?: boolean
  smeUsed?: number
}) {
  const saved: Array<{ asset: FixedAssetEntity; references: readonly object[] }> = []
  const calls: string[] = []
  const drafts: FixedAssetJournalDraft[] = []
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
      smeGuard: (_year: unknown, adding: number, cap: number) => {
        calls.push(`sme-guard:${adding}:${cap}`)
        return smeGuard
      },
      save: async (asset: FixedAssetEntity, _key: string, references: readonly object[]) => {
        saved.push({ asset, references })
        return { id: asset.id, revision: asset.expectedRevision + 1 }
      },
    }),
  }
  const preparation: FixedAssetReferences<WriteEffect> = {
    accountId: approver,
    thresholdYen: 500000,
    authorize: async (number, author, submittedAt) => {
      calls.push(`authorize:${number}:${author}:${submittedAt}`)
      const payload = state.latest && FixedAssetEntity.approvalPayloadOf(state.latest)
      if (!payload) {
        throw new Error("no payload")
      }
      return { approval: approvalFor(payload, { number }), guard: approvalGuard }
    },
    organizationUnit: async (id) => {
      calls.push(`unit:${id}`)
      return state.unit !== false
    },
    openPeriod: async (date) => {
      calls.push(`period:${date}`)
      return state.closed ? "closed" : periodGuard
    },
    journal:
      state.journal === false
        ? null
        : {
            entryId,
            open: async (draft) => {
              drafts.push(draft)
              return [journalStatement]
            },
          },
  }
  return { context, preparation, saved, calls, drafts }
}

const next = (
  snapshot: FixedAssetSnapshot,
  extra: Partial<FixedAssetChangeValue>,
): Readonly<FixedAssetChangeValue> => ({
  ...FixedAssetEntity.commandOf(snapshot),
  expected_revision: snapshot.expected_revision + 1,
  ...extra,
})

test("基準未満の登録は承認を求めずに保存し、組織の単位を確かめる", async () => {
  const { context, preparation, saved, calls } = fake({})
  const command = assetOf({ acquisition_cost_yen: 400000, organization_unit_id: unitId })
  expect(
    await new RecordFixedAsset(unitContext, { ...context, ...preparation }).execute({
      ...command,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(calls).toEqual([`unit:${unitId}`])
  expect(saved[0]?.references).toEqual([])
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
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_approval_required" })
  expect(large.saved).toEqual([])
  const closed = fake({ unit: false })
  expect(
    await new RecordFixedAsset(unitContext, {
      ...closed.context,
      ...closed.preparation,
    }).execute({
      ...assetOf({ organization_unit_id: unitId }),
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_organization_unavailable" })
})

test("登録は下書きを記録した人と下書きの版の時刻で承認を確かめ、承認の検査を同じバッチに並べる", async () => {
  const latest = snapshotOf(null, assetOf({ change: { type: "drafted" } }))
  const { context, preparation, saved, calls } = fake({ latest })
  const command = next(latest, { change: { type: "registered", application_number: 7 } })
  expect(
    await new RecordFixedAsset(unitContext, { ...context, ...preparation }).execute({
      ...command,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 2,
  })
  expect(calls).toEqual([`authorize:7:${requester}:${recordedAt}`])
  expect(saved[0]?.references).toEqual([approvalGuard])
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

test("除却と売却の記録は締めていない期間を確かめ、除却の月までの償却と仕訳の下書きを同じバッチに並べる", async () => {
  const latest = requested()
  const { context, preparation, saved, calls, drafts } = fake({ latest })
  const command = next(latest, { change: { type: "disposed", application_number: 9 } })
  expect(
    await new RecordFixedAsset(unitContext, { ...context, ...preparation }).execute({
      ...command,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 3,
  })
  expect(calls).toEqual([`authorize:9:${requester}:${recordedAt}`, "last", "period:2027-12-10"])
  expect(saved[0]?.references).toEqual([approvalGuard, periodGuard, journalStatement])
  expect(saved[0]?.asset.disposalResult?.journal_entry).toEqual({
    id: entryId,
    revision: 1,
  })
  expect(drafts[0]?.source).toEqual({
    context: "fixed_asset_disposal",
    record_id: command.id,
    revision: 3,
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
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_period_closed" })
  expect(closed.saved).toEqual([])
  const plain = fake({ latest, journal: false })
  await new RecordFixedAsset(unitContext, {
    ...plain.context,
    ...plain.preparation,
  }).execute({
    ...command,
    key: crypto.randomUUID(),
  })
  expect(plain.saved[0]?.references).toEqual([approvalGuard, periodGuard])
  expect(plain.saved[0]?.asset.disposalResult?.journal_entry).toBeNull()
})

test("特例の資産の除却は事業年度の合計を読み、上限の検査を同じバッチに並べる", async () => {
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
    key: crypto.randomUUID(),
  })
  expect(calls).toContain("sme")
  expect(calls).toContain("sme-guard:350000:3000000")
  expect(saved[0]?.references).toEqual([approvalGuard, periodGuard, smeGuard, journalStatement])
})
