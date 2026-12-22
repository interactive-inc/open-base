import { ConflictError } from "@open-base/core/lib/errors"
import { describe, expect, test } from "vitest"
import {
  type FixedAssetSnapshot,
  FixedAssetEntity,
} from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset.entity"
import { DepreciationCalculator } from "@open-base/core/accounting/fixed-asset/lib/depreciation/compute-depreciation"
import { FixedAssetRuleResolver } from "@open-base/core/accounting/fixed-asset/lib/depreciation/resolve-fixed-asset-rule"
import type { FixedAssetChangeValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-change.value"
import {
  approvalFor,
  approver,
  assetOf,
  contextOf,
  fiscal2027,
  requester,
  snapshotOf,
} from "@open-base/core/accounting/fixed-asset/test/fixed-asset.test-support"
import type { DepreciationLine } from "@open-base/core/accounting/fixed-asset/lib/depreciation/compute-depreciation"
import type { FixedAssetRule } from "@open-base/core/accounting/fixed-asset/lib/depreciation/resolve-fixed-asset-rule"

const next = (
  snapshot: FixedAssetSnapshot,
  extra: Partial<FixedAssetChangeValue>,
): Readonly<FixedAssetChangeValue> => ({
  ...FixedAssetEntity.commandOf(snapshot),
  expected_revision: snapshot.expected_revision + 1,
  ...extra,
})

/** 取得価額が基準以上の資産を、下書きから承認を受けて登録する。 */
function registered(extra: Partial<FixedAssetChangeValue> = {}) {
  const draft = snapshotOf(
    null,
    assetOf({ change: { type: "drafted" }, ...extra }),
    contextOf({ thresholdYen: 0 }),
  )
  const payload = FixedAssetEntity.approvalPayloadOf(draft)
  if (!payload) {
    throw new Error("no payload")
  }
  return snapshotOf(
    draft,
    next(draft, { change: { type: "registered", application_number: 7 } }),
    contextOf({ accountId: approver, thresholdYen: 0, approval: approvalFor(payload) }),
  )
}

/** 9月まで償却を記録した状態。 */
function throughSeptember(snapshot: FixedAssetSnapshot) {
  const rule = FixedAssetRuleResolver.resolveFixedAssetRule(snapshot) as FixedAssetRule
  return DepreciationCalculator.computeDepreciation({
    content: snapshot,
    rule,
    last: null,
    fiscalYear: fiscal2027,
    through: "2027-09",
  }) as DepreciationLine
}

describe("登録", () => {
  test("取得価額が基準未満なら直接登録し、基準以上なら承認の申請番号を求める", () => {
    const asset = snapshotOf(null, assetOf())
    expect(asset).toMatchObject({
      status: "in_service",
      pending: null,
      requested_by: requester,
      basis: { revision: 1, application_number: null },
      rule_version: "straight_line:2007-04-01",
      residual_yen: 1,
    })
    expect(
      FixedAssetEntity.change(null, assetOf(), contextOf({ thresholdYen: 1000000 })),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_approval_required" })
  })

  test("下書きの版を本文にした本人以外の承認で登録し、本文の違う承認と最初の版の申請番号は拒否する", () => {
    const asset = registered()
    expect(asset).toMatchObject({
      status: "in_service",
      requested_by: requester,
      basis: { revision: 2, application_number: 7 },
    })
    const draft = snapshotOf(null, assetOf({ change: { type: "drafted" } }), contextOf())
    const other = snapshotOf(null, assetOf({ change: { type: "drafted" } }), contextOf())
    const command = next(draft, { change: { type: "registered", application_number: 7 } })
    expect(
      FixedAssetEntity.change(
        draft,
        command,
        contextOf({
          thresholdYen: 0,
          approval: approvalFor(FixedAssetEntity.approvalPayloadOf(other)!),
        }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_approval_invalid" })
    expect(
      FixedAssetEntity.change(
        null,
        assetOf({ change: { type: "registered", application_number: 7 } }),
        contextOf({ thresholdYen: 0 }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_approval_invalid" })
  })

  test("下書きは直せ、下書きと違う内容の登録と取り下げた下書きへの版は拒否する", () => {
    const draft = snapshotOf(null, assetOf({ change: { type: "drafted" } }))
    const edited = snapshotOf(draft, next(draft, { change: { type: "drafted" }, name: "Rack B" }))
    expect(edited).toMatchObject({ status: "pending", pending: "register", name: "Rack B" })
    expect(
      FixedAssetEntity.change(
        edited,
        next(edited, { name: "Rack C", change: { type: "registered", application_number: null } }),
        contextOf(),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "invalid_fixed_asset_transition" })
    const withdrawn = snapshotOf(edited, next(edited, { change: { type: "withdrawn" } }))
    expect(withdrawn).toMatchObject({ status: "withdrawn", pending: null })
    expect(
      FixedAssetEntity.change(
        withdrawn,
        next(withdrawn, { change: { type: "drafted" } }),
        contextOf(),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_closed" })
  })

  test("版の番号が直前の版の次でなければ競合にし、方法に合わない取得価額は登録しない", () => {
    const asset = snapshotOf(null, assetOf())
    expect(
      FixedAssetEntity.change(
        asset,
        {
          ...next(asset, { name: "B" }),
          expected_revision: 5,
          change: { type: "corrected", application_number: null },
        },
        contextOf(),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_revision_conflict" })
    expect(
      FixedAssetEntity.change(
        null,
        assetOf({ method: "immediate", useful_life_years: null, acquisition_cost_yen: 150000 }),
        contextOf(),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_cost_out_of_range" })
  })

  test("主要な事業でない貸付けに使う資産は少額の資産にせず、申請の本文はその旨を持つときだけ載せる", () => {
    const lent = {
      method: "immediate",
      useful_life_years: null,
      acquisition_cost_yen: 50000,
      non_core_lending: true,
    } as const
    expect(FixedAssetEntity.change(null, assetOf(lent), contextOf())).toMatchObject({
      constructor: ConflictError,
      code: "fixed_asset_lending_excluded",
    })
    const draft = snapshotOf(
      null,
      assetOf({ change: { type: "drafted" }, non_core_lending: true }),
      contextOf({ thresholdYen: 0 }),
    )
    expect(
      JSON.parse(FixedAssetEntity.approvalPayloadOf(draft)?.fixed_asset_terms ?? "{}"),
    ).toMatchObject({ non_core_lending: true })
    const plain = snapshotOf(
      null,
      assetOf({ change: { type: "drafted" } }),
      contextOf({ thresholdYen: 0 }),
    )
    expect(FixedAssetEntity.approvalPayloadOf(plain)?.fixed_asset_terms).not.toContain(
      "non_core_lending",
    )
  })
})

describe("訂正", () => {
  test("償却の計算に依らない項目は承認なしで訂正し、内容の同じ訂正は拒否する", () => {
    const asset = registered()
    const corrected = snapshotOf(
      asset,
      next(asset, {
        name: "Rack A",
        location: { municipality: "Other City", detail: null },
        change: { type: "corrected", application_number: null },
      }),
      contextOf({ thresholdYen: 0 }),
    )
    expect(corrected).toMatchObject({
      name: "Rack A",
      basis: { revision: 3, application_number: null },
    })
    expect(
      FixedAssetEntity.change(
        corrected,
        next(corrected, { change: { type: "corrected", application_number: null } }),
        contextOf(),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_unchanged" })
  })

  test("取得価額の訂正は申請の版の承認を受け、償却を記録した後は取得日と方法を変えない", () => {
    const asset = registered()
    const correction = { ...FixedAssetEntity.commandOf(asset), acquisition_cost_yen: 1200000 }
    const {
      id: _id,
      expected_revision: _r,
      correction: _c,
      disposal: _d,
      change: _t,
      reason: _reason,
      ...content
    } = correction
    expect(
      FixedAssetEntity.change(
        asset,
        next(asset, { ...content, change: { type: "corrected", application_number: null } }),
        contextOf({ thresholdYen: 0 }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_approval_required" })
    const requested = snapshotOf(
      asset,
      next(asset, { correction: content, change: { type: "correction_requested" } }),
      contextOf({ thresholdYen: 0 }),
    )
    expect(requested).toMatchObject({ pending: "correct", acquisition_cost_yen: 1000000 })
    const payload = FixedAssetEntity.approvalPayloadOf(requested)!
    expect(payload.fixed_asset_action).toBe("correct")
    const corrected = snapshotOf(
      requested,
      next(requested, {
        ...content,
        correction: null,
        change: { type: "corrected", application_number: 8 },
      }),
      contextOf({
        accountId: approver,
        thresholdYen: 0,
        approval: approvalFor(payload, { number: 8 }),
      }),
    )
    expect(corrected).toMatchObject({
      acquisition_cost_yen: 1200000,
      pending: null,
      basis: { revision: 4, application_number: 8 },
    })
    const last = throughSeptember(corrected)
    expect(
      FixedAssetEntity.change(
        corrected,
        next(corrected, {
          correction: { ...content, method: "declining_balance" },
          change: { type: "correction_requested" },
        }),
        contextOf({ thresholdYen: 0, last }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_basis_fixed" })
  })
})

describe("除却と売却", () => {
  const disposal = {
    kind: "sold" as const,
    on: "2027-12-10",
    fiscal_year: fiscal2027,
    proceeds_yen: 900000,
    reason: "Sold to a buyer",
  }

  test("申請の承認を受けて記録し、除却の月までの償却と売却の益と仕訳の下書きを固定する", () => {
    const asset = registered()
    const last = throughSeptember(asset)
    expect(last).toMatchObject({ to_month: "2027-09", accumulated_yen: 100000 })
    expect(
      FixedAssetEntity.change(
        asset,
        next(asset, { disposal, change: { type: "disposed", application_number: 9 } }),
        contextOf({ last }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "invalid_fixed_asset_transition" })
    const requested = snapshotOf(
      asset,
      next(asset, { disposal, change: { type: "disposal_requested" } }),
      contextOf({ last }),
    )
    expect(requested).toMatchObject({ status: "in_service", pending: "dispose" })
    const payload = FixedAssetEntity.approvalPayloadOf(requested)!
    const entry = crypto.randomUUID()
    const sold = snapshotOf(
      requested,
      next(requested, { change: { type: "disposed", application_number: 9 } }),
      contextOf({
        accountId: approver,
        last,
        approval: approvalFor(payload, { number: 9 }),
        journalEntryId: entry,
      }),
    )
    expect(sold.status).toBe("sold")
    expect(sold.disposal_result).toMatchObject({
      catch_up: { from_month: "2027-10", to_month: "2027-12", amount_yen: 50000 },
      accumulated_yen: 150000,
      book_value_yen: 850000,
      gain_yen: 50000,
      loss_yen: 0,
      journal_entry: { id: entry, revision: 1 },
    })
    const draft = FixedAssetEntity.disposalJournalDraftOf(sold)
    expect(draft?.source).toEqual({
      context: "fixed_asset_disposal",
      record_id: sold.id,
      revision: 4,
    })
    expect(draft?.lines).toEqual([
      { role: "depreciation", side: "debit", amount_yen: 50000 },
      { role: "accumulated", side: "debit", amount_yen: 100000 },
      { role: "proceeds", side: "debit", amount_yen: 900000 },
      { role: "asset", side: "credit", amount_yen: 1000000 },
      { role: "gain", side: "credit", amount_yen: 50000 },
    ])
    expect(
      FixedAssetEntity.change(
        sold,
        next(sold, { disposal: null, change: { type: "withdrawn" } }),
        contextOf(),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_closed" })
  })

  test("帳簿価額より安い除却は損にし、記録した月より前の除却と申請と違う内容は拒否する", () => {
    const asset = registered()
    const last = throughSeptember(asset)
    const scrapped = { ...disposal, kind: "disposed" as const, on: "2027-09-30", proceeds_yen: 0 }
    const requested = snapshotOf(
      asset,
      next(asset, { disposal: scrapped, change: { type: "disposal_requested" } }),
      contextOf({ last }),
    )
    const payload = FixedAssetEntity.approvalPayloadOf(requested)!
    const disposed = snapshotOf(
      requested,
      next(requested, { change: { type: "disposed", application_number: 9 } }),
      contextOf({ accountId: approver, last, approval: approvalFor(payload, { number: 9 }) }),
    )
    expect(disposed.status).toBe("disposed")
    expect(disposed.disposal_result).toMatchObject({
      catch_up: null,
      book_value_yen: 900000,
      gain_yen: 0,
      loss_yen: 900000,
      journal_entry: null,
    })
    const early = { ...scrapped, on: "2027-08-31" }
    expect(
      FixedAssetEntity.change(
        asset,
        next(asset, { disposal: early, change: { type: "disposal_requested" } }),
        contextOf({ last }),
      ),
    ).toMatchObject({ pending: "dispose" })
    const earlyRequest = snapshotOf(
      asset,
      next(asset, { disposal: early, change: { type: "disposal_requested" } }),
      contextOf({ last }),
    )
    expect(
      FixedAssetEntity.change(
        earlyRequest,
        next(earlyRequest, { change: { type: "disposed", application_number: 9 } }),
        contextOf({
          last,
          approval: approvalFor(FixedAssetEntity.approvalPayloadOf(earlyRequest)!, { number: 9 }),
        }),
      ),
    ).toMatchObject({
      constructor: ConflictError,
      code: "fixed_asset_disposal_before_depreciation",
    })
    expect(
      FixedAssetEntity.change(
        requested,
        next(requested, {
          disposal: { ...scrapped, proceeds_yen: 1 },
          change: { type: "disposed", application_number: 9 },
        }),
        contextOf({ last, approval: approvalFor(payload, { number: 9 }) }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "invalid_fixed_asset_transition" })
  })

  test("一括償却資産は除却しても償却を締めず、売却額を益にする", () => {
    const asset = registered({
      method: "lump_sum",
      useful_life_years: null,
      acquisition_cost_yen: 180000,
      property_tax_class: null,
    })
    const requested = snapshotOf(
      asset,
      next(asset, {
        disposal: { ...disposal, proceeds_yen: 20000 },
        change: { type: "disposal_requested" },
      }),
    )
    const sold = snapshotOf(
      requested,
      next(requested, { change: { type: "disposed", application_number: 9 } }),
      contextOf({
        accountId: approver,
        approval: approvalFor(FixedAssetEntity.approvalPayloadOf(requested)!, { number: 9 }),
        journalEntryId: crypto.randomUUID(),
      }),
    )
    expect(sold.disposal_result).toMatchObject({ catch_up: null, gain_yen: 20000, loss_yen: 0 })
    expect(FixedAssetEntity.disposalJournalDraftOf(sold)?.lines).toEqual([
      { role: "proceeds", side: "debit", amount_yen: 20000 },
      { role: "gain", side: "credit", amount_yen: 20000 },
    ])
  })

  test("特例の資産は除却の月に損金にし、事業年度の上限を超えれば記録しない", () => {
    const asset = registered({
      method: "immediate_sme",
      useful_life_years: null,
      acquisition_cost_yen: 350000,
    })
    const requested = snapshotOf(
      asset,
      next(asset, {
        disposal: { ...disposal, proceeds_yen: 0 },
        change: { type: "disposal_requested" },
      }),
    )
    const command = next(requested, { change: { type: "disposed", application_number: 9 } })
    const approval = approvalFor(FixedAssetEntity.approvalPayloadOf(requested)!, { number: 9 })
    expect(
      FixedAssetEntity.change(
        requested,
        command,
        contextOf({ accountId: approver, approval, smeUsedYen: 2700000 }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_sme_cap_exceeded" })
    const disposed = snapshotOf(
      requested,
      command,
      contextOf({ accountId: approver, approval, smeUsedYen: 0 }),
    )
    expect(disposed.disposal_result).toMatchObject({
      catch_up: { amount_yen: 350000 },
      book_value_yen: 0,
      loss_yen: 0,
    })
  })
})
