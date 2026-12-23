import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { describe, expect, test } from "vitest"
import type { FixedAssetEntity } from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset.entity"
import { FixedAssetJournal } from "@open-base/core/accounting/fixed-asset/domain/services/fixed-asset-journal.service"
import { DepreciableAssetValue } from "@open-base/core/accounting/fixed-asset/domain/values/depreciable-asset.value"
import { FixedAssetMonthValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-month.value"
import { FixedAssetYearValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-year.value"
import {
  approvalFor,
  approver,
  assetOf,
  changed,
  contextOf,
  fiscal2027,
  next,
  recorded,
  requester,
} from "@open-base/core/accounting/fixed-asset/test/fixed-asset.test-support"

const accounts = {
  depreciation: "depreciation",
  accumulated: "accumulated",
  asset: "asset",
  proceeds: "proceeds",
  gain: "gain",
  loss: "loss",
}

/** 除却の仕訳の下書きの行を、勘定科目、貸借、額だけにする。 */
const journalLines = (asset: FixedAssetEntity) =>
  new FixedAssetJournal()
    .disposal(asset, accounts)
    ?.lines.map((line) => [line.account_code, line.side, line.amount_minor])

/** 取得価額が基準以上の資産を、下書きから承認を受けて登録する。 */
function registered(extra: Parameters<typeof assetOf>[0] = {}) {
  const draft = recorded(
    null,
    assetOf({ change: { type: "drafted" }, ...extra }),
    contextOf({ thresholdYen: 0 }),
  )
  const payload = draft.approvalPayload
  if (!payload) {
    throw new Error("no payload")
  }
  return recorded(
    draft,
    next(draft, { change: { type: "registered", application_number: 7 } }),
    contextOf({ accountId: approver, thresholdYen: 0, approval: approvalFor(payload) }),
  )
}

/** 9月まで償却を記録した状態。 */
function throughSeptember(asset: FixedAssetEntity) {
  const depreciable = DepreciableAssetValue.of(asset.version.content)
  if (depreciable instanceof ApplicationError) {
    throw depreciable
  }
  const line = depreciable.depreciate(
    null,
    new FixedAssetYearValue(fiscal2027),
    new FixedAssetMonthValue({ value: "2027-09" }),
  )
  if (line instanceof ApplicationError) {
    throw line
  }
  return line
}

describe("登録", () => {
  test("取得価額が基準未満なら直接登録し、基準以上なら承認の申請番号を求める", () => {
    const asset = recorded(null, assetOf())
    expect(asset).toMatchObject({
      status: "in_service",
      pending: null,
      requestedBy: requester,
      basis: { revision: 1, application_number: null },
      ruleVersion: "straight_line:2007-04-01",
      residualYen: 1,
    })
    expect(changed(null, assetOf(), contextOf({ thresholdYen: 1000000 }))).toMatchObject({
      constructor: ConflictError,
      code: "fixed_asset_approval_required",
    })
  })

  test("下書きの版を本文にした本人以外の承認で登録し、本文の違う承認と最初の版の申請番号は拒否する", () => {
    const asset = registered()
    expect(asset).toMatchObject({
      status: "in_service",
      requestedBy: requester,
      basis: { revision: 2, application_number: 7 },
    })
    const draft = recorded(null, assetOf({ change: { type: "drafted" } }), contextOf())
    const other = recorded(null, assetOf({ change: { type: "drafted" } }), contextOf())
    const command = next(draft, { change: { type: "registered", application_number: 7 } })
    expect(
      changed(
        draft,
        command,
        contextOf({
          thresholdYen: 0,
          approval: approvalFor(other.approvalPayload!),
        }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_approval_invalid" })
    expect(
      changed(
        null,
        assetOf({ change: { type: "registered", application_number: 7 } }),
        contextOf({ thresholdYen: 0 }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_approval_invalid" })
  })

  test("下書きは直せ、下書きと違う内容の登録と取り下げた下書きへの版は拒否する", () => {
    const draft = recorded(null, assetOf({ change: { type: "drafted" } }))
    const edited = recorded(draft, next(draft, { change: { type: "drafted" }, name: "Rack B" }))
    expect(edited).toMatchObject({
      status: "pending",
      pending: "register",
      version: { name: "Rack B" },
    })
    expect(
      changed(
        edited,
        next(edited, { name: "Rack C", change: { type: "registered", application_number: null } }),
        contextOf(),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "invalid_fixed_asset_transition" })
    const withdrawn = recorded(edited, next(edited, { change: { type: "withdrawn" } }))
    expect(withdrawn).toMatchObject({ status: "withdrawn", pending: null })
    expect(
      changed(withdrawn, next(withdrawn, { change: { type: "drafted" } }), contextOf()),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_closed" })
  })

  test("版の番号が直前の版の次でなければ競合にし、方法に合わない取得価額は登録しない", () => {
    const asset = recorded(null, assetOf())
    expect(
      changed(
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
      changed(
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
    expect(changed(null, assetOf(lent), contextOf())).toMatchObject({
      constructor: ConflictError,
      code: "fixed_asset_lending_excluded",
    })
    const draft = recorded(
      null,
      assetOf({ change: { type: "drafted" }, non_core_lending: true }),
      contextOf({ thresholdYen: 0 }),
    )
    expect(JSON.parse(draft.approvalPayload?.fixed_asset_terms ?? "{}")).toMatchObject({
      non_core_lending: true,
    })
    const plain = recorded(
      null,
      assetOf({ change: { type: "drafted" } }),
      contextOf({ thresholdYen: 0 }),
    )
    expect(plain.approvalPayload?.fixed_asset_terms).not.toContain("non_core_lending")
  })
})

describe("訂正", () => {
  test("償却の計算に依らない項目は承認なしで訂正し、内容の同じ訂正は拒否する", () => {
    const asset = registered()
    const corrected = recorded(
      asset,
      next(asset, {
        name: "Rack A",
        location: { municipality: "Other City", detail: null },
        change: { type: "corrected", application_number: null },
      }),
      contextOf({ thresholdYen: 0 }),
    )
    expect(corrected).toMatchObject({
      version: { name: "Rack A" },
      basis: { revision: 3, application_number: null },
    })
    expect(
      changed(
        corrected,
        next(corrected, { change: { type: "corrected", application_number: null } }),
        contextOf(),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_unchanged" })
  })

  test("取得価額の訂正は申請の版の承認を受け、償却を記録した後は取得日と方法を変えない", () => {
    const asset = registered()
    const correction = { ...asset.version, acquisition_cost_yen: 1200000 }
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
      changed(
        asset,
        next(asset, { ...content, change: { type: "corrected", application_number: null } }),
        contextOf({ thresholdYen: 0 }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_approval_required" })
    const requested = recorded(
      asset,
      next(asset, { correction: content, change: { type: "correction_requested" } }),
      contextOf({ thresholdYen: 0 }),
    )
    expect(requested).toMatchObject({
      pending: "correct",
      version: { acquisition_cost_yen: 1000000 },
    })
    const payload = requested.approvalPayload!
    expect(payload.fixed_asset_action).toBe("correct")
    const corrected = recorded(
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
      version: { acquisition_cost_yen: 1200000 },
      pending: null,
      basis: { revision: 4, application_number: 8 },
    })
    const last = throughSeptember(corrected)
    expect(
      changed(
        corrected,
        next(corrected, {
          correction: { ...content, method: "declining_balance" },
          change: { type: "correction_requested" },
        }),
        contextOf({ thresholdYen: 0, last }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_basis_fixed" })
  })

  test("取得価額は、記録した償却累計額に備忘価額を足した額より低く訂正しない", () => {
    const asset = registered()
    const last = throughSeptember(asset)
    const costing = (acquisition_cost_yen: number) => ({
      ...asset.version.content,
      acquisition_cost_yen,
    })
    for (const change of [
      { correction: costing(100000), change: { type: "correction_requested" as const } },
      { ...costing(100000), change: { type: "corrected" as const, application_number: null } },
    ]) {
      expect(changed(asset, next(asset, change), contextOf({ last }))).toMatchObject({
        constructor: ConflictError,
        code: "fixed_asset_cost_below_depreciation",
      })
    }
    expect(
      changed(
        asset,
        next(asset, {
          ...costing(100001),
          change: { type: "corrected", application_number: null },
        }),
        contextOf({ last }),
      ),
    ).toMatchObject({ version: { acquisition_cost_yen: 100001 } })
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
      changed(
        asset,
        next(asset, { disposal, change: { type: "disposed", application_number: 9 } }),
        contextOf({ last }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "invalid_fixed_asset_transition" })
    const requested = recorded(
      asset,
      next(asset, { disposal, change: { type: "disposal_requested" } }),
      contextOf({ last }),
    )
    expect(requested).toMatchObject({ status: "in_service", pending: "dispose" })
    const payload = requested.approvalPayload!
    const entry = crypto.randomUUID()
    const sold = recorded(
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
    expect(sold.disposalResult).toMatchObject({
      catch_up: { from_month: "2027-10", to_month: "2027-12", amount_yen: 50000 },
      accumulated_yen: 150000,
      book_value_yen: 850000,
      gain_yen: 50000,
      loss_yen: 0,
      journal_entry: { id: entry, revision: 1 },
    })
    const draft = new FixedAssetJournal().disposal(sold, accounts)
    expect(draft?.source).toEqual({
      context: "fixed_asset_disposal",
      record_id: sold.id,
      revision: 4,
    })
    expect(journalLines(sold)).toEqual([
      ["depreciation", "debit", 50000],
      ["accumulated", "debit", 100000],
      ["proceeds", "debit", 900000],
      ["asset", "credit", 1000000],
      ["gain", "credit", 50000],
    ])
    expect(
      changed(sold, next(sold, { disposal: null, change: { type: "withdrawn" } }), contextOf()),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_closed" })
  })

  test("帳簿価額より安い除却は損にし、記録した月より前の除却と申請と違う内容は拒否する", () => {
    const asset = registered()
    const last = throughSeptember(asset)
    const scrapped = { ...disposal, kind: "disposed" as const, on: "2027-09-30", proceeds_yen: 0 }
    const requested = recorded(
      asset,
      next(asset, { disposal: scrapped, change: { type: "disposal_requested" } }),
      contextOf({ last }),
    )
    const payload = requested.approvalPayload!
    const disposed = recorded(
      requested,
      next(requested, { change: { type: "disposed", application_number: 9 } }),
      contextOf({ accountId: approver, last, approval: approvalFor(payload, { number: 9 }) }),
    )
    expect(disposed.status).toBe("disposed")
    expect(disposed.disposalResult).toMatchObject({
      catch_up: null,
      book_value_yen: 900000,
      gain_yen: 0,
      loss_yen: 900000,
      journal_entry: null,
    })
    const early = { ...scrapped, on: "2027-08-31" }
    expect(
      changed(
        asset,
        next(asset, { disposal: early, change: { type: "disposal_requested" } }),
        contextOf({ last }),
      ),
    ).toMatchObject({ pending: "dispose" })
    const earlyRequest = recorded(
      asset,
      next(asset, { disposal: early, change: { type: "disposal_requested" } }),
      contextOf({ last }),
    )
    expect(
      changed(
        earlyRequest,
        next(earlyRequest, { change: { type: "disposed", application_number: 9 } }),
        contextOf({
          last,
          approval: approvalFor(earlyRequest.approvalPayload!, { number: 9 }),
        }),
      ),
    ).toMatchObject({
      constructor: ConflictError,
      code: "fixed_asset_disposal_before_depreciation",
    })
    expect(
      changed(
        requested,
        next(requested, {
          disposal: { ...scrapped, proceeds_yen: 1 },
          change: { type: "disposed", application_number: 9 },
        }),
        contextOf({ last, approval: approvalFor(payload, { number: 9 }) }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "invalid_fixed_asset_transition" })
  })

  test("取得価額が償却累計額より低い版が残る資産の除却は、例外にせず断る", () => {
    const asset = registered()
    const last = throughSeptember(asset)
    const low = recorded(
      asset,
      next(asset, {
        acquisition_cost_yen: 99999,
        change: { type: "corrected", application_number: null },
      }),
      contextOf(),
    )
    const requested = recorded(
      low,
      next(low, { disposal, change: { type: "disposal_requested" } }),
      contextOf({ last }),
    )
    expect(
      changed(
        requested,
        next(requested, { change: { type: "disposed", application_number: 9 } }),
        contextOf({
          accountId: approver,
          last,
          approval: approvalFor(requested.approvalPayload!, { number: 9 }),
        }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_cost_below_depreciation" })
  })

  test("一括償却資産は除却しても償却を締めず、売却額を益にする", () => {
    const asset = registered({
      method: "lump_sum",
      useful_life_years: null,
      acquisition_cost_yen: 180000,
      property_tax_class: null,
    })
    const requested = recorded(
      asset,
      next(asset, {
        disposal: { ...disposal, proceeds_yen: 20000 },
        change: { type: "disposal_requested" },
      }),
    )
    const sold = recorded(
      requested,
      next(requested, { change: { type: "disposed", application_number: 9 } }),
      contextOf({
        accountId: approver,
        approval: approvalFor(requested.approvalPayload!, { number: 9 }),
        journalEntryId: crypto.randomUUID(),
      }),
    )
    expect(sold.disposalResult).toMatchObject({ catch_up: null, gain_yen: 20000, loss_yen: 0 })
    expect(journalLines(sold)).toEqual([
      ["proceeds", "debit", 20000],
      ["gain", "credit", 20000],
    ])
  })

  test("特例の資産は除却の月に損金にし、事業年度の上限を超えれば記録しない", () => {
    const asset = registered({
      method: "immediate_sme",
      useful_life_years: null,
      acquisition_cost_yen: 350000,
    })
    const requested = recorded(
      asset,
      next(asset, {
        disposal: { ...disposal, proceeds_yen: 0 },
        change: { type: "disposal_requested" },
      }),
    )
    const command = next(requested, { change: { type: "disposed", application_number: 9 } })
    const approval = approvalFor(requested.approvalPayload!, { number: 9 })
    expect(
      changed(
        requested,
        command,
        contextOf({ accountId: approver, approval, smeUsedYen: 2700000 }),
      ),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_sme_cap_exceeded" })
    const disposed = recorded(
      requested,
      command,
      contextOf({ accountId: approver, approval, smeUsedYen: 0 }),
    )
    expect(disposed.disposalResult).toMatchObject({
      catch_up: { amount_yen: 350000 },
      book_value_yen: 0,
      loss_yen: 0,
    })
  })
})
