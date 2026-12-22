import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import {
  type FixedAssetRunCandidate,
  FixedAssetRunEntity,
} from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset-run.entity"
import {
  assetOf,
  runOf,
  snapshotOf,
} from "@open-base/core/accounting/fixed-asset/test/fixed-asset.test-support"

const candidate = (extra: Parameters<typeof assetOf>[0] = {}): FixedAssetRunCandidate => ({
  snapshot: snapshotOf(null, assetOf(extra)),
  revision: 1,
  last: null,
})
const context = { journalEntryId: null, smeUsedYen: 0, remaining: false }

test("候補ごとに前の記録の次の月から指定の月までを一行にし、合計の仕訳の下書きを作る", () => {
  const rack = candidate()
  const desk = candidate({
    method: "immediate_sme",
    useful_life_years: null,
    acquisition_cost_yen: 350000,
    service_started_on: "2027-06-01",
    acquired_on: "2027-06-01",
  })
  const later = candidate({ acquired_on: "2027-10-01", service_started_on: "2027-10-01" })
  const entry = crypto.randomUUID()
  const run = FixedAssetRunEntity.plan(runOf(), [rack, desk, later], {
    ...context,
    journalEntryId: entry,
  })
  if (run instanceof ApplicationError) {
    throw run
  }
  expect(run.lines.map((line) => [line.fixed_asset_id, line.from_month, line.amount_yen])).toEqual([
    [rack.snapshot.id, "2027-04", 100000],
    [desk.snapshot.id, "2027-06", 350000],
  ])
  expect(run.toSnapshot()).toMatchObject({
    total_yen: 450000,
    entry_date: "2027-09-30",
    journal_entry: { id: entry, revision: 1 },
    remaining: false,
  })
  expect(run.smeCapYen).toBe(3000000)
  expect(run.smeAddingYen).toBe(350000)
  expect(FixedAssetRunEntity.journalDraftOf(run.toSnapshot())).toMatchObject({
    entry_date: "2027-09-30",
    source: { context: "fixed_asset_depreciation", record_id: run.id, revision: 1 },
    lines: [
      { role: "depreciation", side: "debit", amount_yen: 450000 },
      { role: "accumulated", side: "credit", amount_yen: 450000 },
    ],
  })
})

test("記録する資産が無ければ記録せず、前の事業年度を記録していない資産があれば資産を示して拒否する", () => {
  expect(FixedAssetRunEntity.plan(runOf(), [], context)).toMatchObject({
    constructor: ConflictError,
    code: "fixed_asset_run_empty",
  })
  const old = candidate({ acquired_on: "2026-04-01", service_started_on: "2026-04-01" })
  expect(FixedAssetRunEntity.plan(runOf(), [candidate(), old], context)).toMatchObject({
    constructor: ConflictError,
    code: `fixed_asset_year_unrecorded:${old.snapshot.id}`,
  })
})

test("特例の資産は記録済みと合わせて事業年度の上限を超えれば記録しない", () => {
  const desk = candidate({
    method: "immediate_sme",
    useful_life_years: null,
    acquisition_cost_yen: 350000,
  })
  expect(
    FixedAssetRunEntity.plan(runOf(), [desk], { ...context, smeUsedYen: 2700000 }),
  ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_sme_cap_exceeded" })
})

test("上限を超えた候補は次の記録に回し、残りがあることを示す", () => {
  const many = Array.from({ length: 201 }, () => candidate())
  const run = FixedAssetRunEntity.plan(runOf(), many, context)
  if (run instanceof ApplicationError) {
    throw run
  }
  expect(run.lines).toHaveLength(200)
  expect(run.remaining).toBe(true)
  expect(run.journalEntry).toBeNull()
})
