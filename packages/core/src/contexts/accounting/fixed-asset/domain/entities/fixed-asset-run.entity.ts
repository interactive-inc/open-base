import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { DepreciableAssetValue } from "@open-base/core/accounting/fixed-asset/domain/values/depreciable-asset.value"
import type { DepreciationLineValue } from "@open-base/core/accounting/fixed-asset/domain/values/depreciation-line.value"
import type { FixedAssetContentValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-content.value"
import { FixedAssetMonthValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-month.value"
import type { FixedAssetRuleValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-rule.value"
import type { FixedAssetRunChangeValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-run-change.value"
import { FixedAssetYearValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-year.value"
import type { FixedAssetEntity } from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset.entity"

/** 償却を記録する候補。資産の最新の版と、最後に記録した償却。 */
type Candidate = Readonly<{ asset: FixedAssetEntity; last: DepreciationLineValue | null }>

type References = Readonly<{
  /** 仕訳の下書きを作るときの仕訳の識別子。仕訳の勘定科目を設定していなければ null。 */
  journalEntryId: string | null
  /** この事業年度に特例で一度に損金にした取得価額の合計。 */
  smeUsedYen: number
  /** 候補が上限を超えたか。 */
  remaining: boolean
}>

/** 一つの資産の行。償却を計算した資産の版と方法を固定する。 */
type Line = Readonly<{
  assetId: string
  assetRevision: number
  method: FixedAssetContentValue["method"]
  depreciation: DepreciationLineValue
}>

type Props = Readonly<{
  /** 利用者が送った依頼。 */
  version: FixedAssetRunChangeValue
  lines: readonly Line[]
  journalEntry: Readonly<{ id: string; revision: 1 }> | null
  /** 上限を超えて、この記録に入らなかった資産があるか。 */
  remaining: boolean
  /** この記録で特例の損金を足すときの、足す額と事業年度の上限。保存した記録を読んだときは null。 */
  smeCap: Readonly<{ addingYen: number; capYen: number }> | null
}>

/**
 * 期間の償却の記録。候補の資産ごとに、前に記録した月の次の月から指定の月までの償却額を計算して一行にする。
 * 記録する月の無い資産と償却を終えた資産は入れず、額が0円の行も月を進めるために入れる。前の事業年度を
 * 記録していない資産や規則を当てられない資産が一つでもあれば、どの資産かを示して記録しない。
 * 特例の資産は事業年度の上限まで。
 */
export class FixedAssetRunEntity {
  /** 一回の償却の記録に入れる資産の上限。残りは同じ月の次の記録で拾う。 */
  static readonly MAX_LINES = 200

  readonly version
  readonly lines
  readonly journalEntry
  readonly remaining
  readonly smeCap

  constructor(props: Props) {
    this.version = props.version
    this.lines = props.lines
    this.journalEntry = props.journalEntry
    this.remaining = props.remaining
    this.smeCap = props.smeCap
    Object.freeze(this)
  }

  static plan(
    command: FixedAssetRunChangeValue,
    candidates: readonly Candidate[],
    context: References,
  ) {
    const year = new FixedAssetYearValue(command.fiscal_year)
    const through = new FixedAssetMonthValue({ value: command.through_month })
    const lines: Line[] = []
    const smeRules: FixedAssetRuleValue[] = []

    for (const candidate of candidates.slice(0, FixedAssetRunEntity.MAX_LINES)) {
      const depreciable = DepreciableAssetValue.of(candidate.asset.version.content)

      if (depreciable instanceof ApplicationError) {
        return FixedAssetRunEntity.failureFor(candidate.asset.id, depreciable)
      }

      const depreciation = depreciable.depreciate(candidate.last, year, through)

      if (depreciation instanceof ApplicationError) {
        return FixedAssetRunEntity.failureFor(candidate.asset.id, depreciation)
      }

      if (!depreciation) {
        continue
      }

      if (depreciable.content.method === "immediate_sme") {
        smeRules.push(depreciable.rule)
      }

      lines.push({
        assetId: candidate.asset.id,
        assetRevision: candidate.asset.revision,
        method: depreciable.content.method,
        depreciation,
      })
    }

    if (lines.length === 0) {
      return new ConflictError("fixed_asset_run_empty")
    }

    const smeCap = FixedAssetRunEntity.smeCapOf(lines, smeRules, year, context.smeUsedYen)

    if (smeCap instanceof ApplicationError) {
      return smeCap
    }

    const total = FixedAssetRunEntity.sum(lines)

    if (total > BigInt(Number.MAX_SAFE_INTEGER)) {
      return new ConflictError("fixed_asset_amount_out_of_range")
    }

    return new FixedAssetRunEntity({
      version: command,
      lines,
      journalEntry:
        context.journalEntryId && total > 0n ? { id: context.journalEntryId, revision: 1 } : null,
      remaining: context.remaining || candidates.length > FixedAssetRunEntity.MAX_LINES,
      smeCap,
    })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.expected_revision + 1
  }

  get totalYen() {
    return Number(FixedAssetRunEntity.sum(this.lines))
  }

  /** 仕訳の下書きの日付。償却を記録する最後の月の末日。 */
  get entryDate() {
    return new FixedAssetMonthValue({ value: this.version.through_month }).lastDay
  }

  /** 記録した人に返す要約。再送でも同じ形を返す。 */
  get summary() {
    return {
      id: this.id,
      revision: this.revision,
      lines: this.lines.length,
      total_yen: this.totalYen,
      journal_entry: this.journalEntry,
      remaining: this.remaining,
    }
  }

  /** 特例の資産で足す額が事業年度の上限に収まるか。当てた版の上限が違えば、最も低い上限で確かめる。 */
  private static smeCapOf(
    lines: readonly Line[],
    rules: readonly FixedAssetRuleValue[],
    year: FixedAssetYearValue,
    used: number,
  ) {
    const adding = Number(
      FixedAssetRunEntity.sum(lines.filter((line) => line.method === "immediate_sme")),
    )

    const rule = rules.toSorted(
      (left, right) => (left.smeCapFor(year) ?? 0) - (right.smeCapFor(year) ?? 0),
    )[0]

    if (adding === 0 || !rule) {
      return null
    }

    return (
      rule.checkSmeCap(year, used, adding) ?? {
        addingYen: adding,
        capYen: rule.smeCapFor(year) ?? 0,
      }
    )
  }

  /** 記録できない資産を識別子に添えて示す。 */
  private static failureFor(assetId: string, cause: ApplicationError) {
    return new ConflictError(`${cause.code}:${assetId}`, undefined, { cause })
  }

  /** 数のまま足すと上限に近い額で丸められるため、BigIntで足す。 */
  private static sum(lines: readonly Line[]) {
    return lines.reduce((total, line) => total + BigInt(line.depreciation.amount_yen), 0n)
  }
}
