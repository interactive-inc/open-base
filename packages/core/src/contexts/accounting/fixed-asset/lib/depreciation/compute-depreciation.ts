import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { DepreciableAsset } from "@open-base/core/accounting/fixed-asset/lib/depreciation/depreciation-input-rules"
import type { FixedAssetRule } from "@open-base/core/accounting/fixed-asset/lib/depreciation/resolve-fixed-asset-rule"
import {
  type FiscalYear,
  fixedAssetMonthRules,
} from "@open-base/core/accounting/fixed-asset/lib/depreciation/fixed-asset-month-rules"

/**
 * 一つの資産の、最後に記録した償却の状態。`fy_accumulated_before_yen` はその事業年度の期首までの償却累計額、
 * `revised_base_yen` は200%定率法で改定償却率に切り替えた改定取得価額、`elapsed_months` は一括償却資産が
 * 供用した事業年度の初めから数えた月の数。
 */
export type DepreciationState = Readonly<{
  to_month: string
  fiscal_year: FiscalYear
  accumulated_yen: number
  fy_accumulated_before_yen: number
  revised_base_yen: number | null
  elapsed_months: number | null
  book_after_yen: number
}>

/** 記録する一回の償却。`from_month` から `to_month` までの月の償却額と、記録した後の状態。 */
export type DepreciationLine = DepreciationState &
  Readonly<{ from_month: string; amount_yen: number; cost_yen: number }>

type DepreciationInput = Readonly<{
  content: DepreciableAsset
  rule: FixedAssetRule
  last: DepreciationState | null
  fiscalYear: FiscalYear
  /** 償却を記録する最後の月。事業年度に入る。 */
  through: string
}>

type Start = Readonly<{
  before: number
  inYear: number
  from: string
  revised: number | null
  elapsed: number | null
  /** 事業年度の初めの版で、200%定率法の改定償却率への切り替えを判定するか。 */
  decides: boolean
}>

export class DepreciationCalculator {
  private constructor() {}

  private static readonly max = (left: bigint, right: bigint) => (left > right ? left : right)
  private static readonly min = (left: bigint, right: bigint) => (left < right ? left : right)
  /**
   * 1年未満の事業年度の率。年の率に月の数を掛けて12で割り（耐用年数省令5条2項、改定償却率は同条4項）、
   * 小数第3位未満を切り上げる。省令は端数の扱いを定めないので、切上げは条文で確かめていない。
   */
  private static readonly adjust = (rate: number, months: number) =>
    months === 12 ? rate : Math.floor((rate * months + 11) / 12)

  /** 前の記録と期首の状態から、この事業年度で償却を始める月と、期首までと年度の中で記録した額を決める。 */
  private static startOf(
    input: DepreciationInput,
    first: string,
    last: string,
  ): Start | ConflictError | null {
    const content = input.content
    const rule = input.rule
    const year = input.fiscalYear
    const through = input.through
    const previous = input.last

    if (previous) {
      if (previous.fiscal_year.starts_on === year.starts_on) {
        if (previous.fiscal_year.ends_on !== year.ends_on) {
          return new ConflictError("fixed_asset_year_mismatch")
        }

        if (previous.to_month >= through) {
          return null
        }

        return {
          before: previous.fy_accumulated_before_yen,
          inYear: previous.accumulated_yen - previous.fy_accumulated_before_yen,
          from: fixedAssetMonthRules.nextMonth(previous.to_month),
          revised: previous.revised_base_yen,
          elapsed: previous.elapsed_months,
          decides: false,
        }
      }

      if (previous.fiscal_year.ends_on >= year.starts_on) {
        return new ConflictError("fixed_asset_year_mismatch")
      }

      const finished = previous.book_after_yen <= rule.residual_yen

      const contiguous =
        previous.to_month === fixedAssetMonthRules.monthOf(previous.fiscal_year.ends_on) &&
        fixedAssetMonthRules.nextDay(previous.fiscal_year.ends_on) === year.starts_on

      if (!finished && !contiguous) {
        return new ConflictError("fixed_asset_year_unrecorded")
      }

      return {
        before: previous.accumulated_yen,
        inYear: 0,
        from: first,
        revised: previous.revised_base_yen,
        elapsed: previous.elapsed_months,
        decides: true,
      }
    }

    const opening = content.opening

    if (opening) {
      if (fixedAssetMonthRules.monthOf(opening.on) > last) {
        return null
      }

      if (opening.on !== year.starts_on) {
        return new ConflictError("fixed_asset_year_unrecorded")
      }

      return {
        before: opening.accumulated_yen,
        inYear: 0,
        from: first,
        revised: opening.revised_base_yen,
        elapsed: null,
        decides: true,
      }
    }

    const service = fixedAssetMonthRules.monthOf(content.service_started_on)

    if (service > through) {
      return null
    }

    if (service < first) {
      return new ConflictError("fixed_asset_year_unrecorded")
    }

    return {
      before: 0,
      inYear: 0,
      from: content.method === "lump_sum" ? first : service,
      revised: null,
      elapsed: 0,
      decides: true,
    }
  }

  /** 定額法と200%定率法の、この事業年度の償却限度額を月数で按分した、`through` までの累計。 */
  private static decliningOrStraight(
    input: DepreciationInput,
    start: Start,
    range: Readonly<{ first: string; last: string; months: number }>,
  ) {
    const content = input.content
    const rule = input.rule
    const through = input.through
    const rates = rule.rates

    if (!rates) {
      return null
    }

    const cost = BigInt(content.acquisition_cost_yen)
    const service = fixedAssetMonthRules.monthOf(content.service_started_on)
    const begin = service > range.first ? service : range.first
    const total = fixedAssetMonthRules.monthsBetween(begin, range.last)
    const done = fixedAssetMonthRules.monthsBetween(begin, through)
    let revised = start.revised
    let base = cost
    let rate = rates.rate

    if (content.method === "declining_balance") {
      const book = cost - BigInt(start.before)

      if (
        start.decides &&
        revised === null &&
        rates.guarantee !== null &&
        book * BigInt(rates.rate) * 100n < cost * BigInt(rates.guarantee)
      ) {
        revised = Number(book)
      }

      base = revised === null ? book : BigInt(revised)
      rate = revised === null ? rates.rate : (rates.revised ?? rates.rate)
    }

    const annual =
      (base * BigInt(DepreciationCalculator.adjust(rate, range.months)) * BigInt(total)) /
      (1000n * BigInt(range.months))

    const cumulative = (annual * BigInt(done)) / BigInt(total)

    return {
      amount: DepreciationCalculator.max(0n, cumulative - BigInt(start.inYear)),
      revised: content.method === "declining_balance" ? revised : null,
    }
  }

  /**
   * 一つの資産の、事業年度の `through` の月までの償却額を計算する。データベースを使わない純粋な関数。
   *
   * - 定額法は取得価額に償却率を、200%定率法は期首の帳簿価額に償却率を掛けた額を年の償却限度額にし、
   *   期首の帳簿価額に償却率を掛けた額が償却保証額（取得価額に保証率を掛けた額）を下回った事業年度から、
   *   その期首の帳簿価額（改定取得価額）に改定償却率を掛ける。供用した事業年度は供用の月から月割りにし、
   *   1か月未満は1か月に数える。事業年度の中では月の数で按分した累計から記録した額を引く。
   * - 一括償却資産は供用した事業年度の初めから数えた月の数を36で割った割合の累計、少額の資産は供用の月に
   *   取得価額の全額。
   * - 帳簿価額は備忘価額を下回らない。1円未満は切り捨てる。
   * - 前の事業年度の最後の月まで記録していない資産は、償却を終えていなければ計算しない。記録する月が無ければ null。
   */
  static computeDepreciation(input: DepreciationInput): DepreciationLine | ConflictError | null {
    const content = input.content
    const rule = input.rule
    const year = input.fiscalYear
    const through = input.through
    const range = fixedAssetMonthRules.fiscalYearRange(year)

    if (!range || through < range.first || through > range.last) {
      return new ConflictError("fixed_asset_month_outside_year")
    }

    const start = DepreciationCalculator.startOf(input, range.first, range.last)

    if (start === null || start instanceof ApplicationError) {
      return start
    }

    const cost = BigInt(content.acquisition_cost_yen)
    const limit = cost - BigInt(rule.residual_yen)
    const accumulated = BigInt(start.before + start.inYear)

    if (accumulated >= limit) {
      return null
    }

    let amount: bigint
    let revised: number | null = null
    let elapsed: number | null = null

    if (content.method === "immediate" || content.method === "immediate_sme") {
      amount = cost - accumulated
    } else if (content.method === "lump_sum") {
      elapsed = (start.elapsed ?? 0) + fixedAssetMonthRules.monthsBetween(start.from, through)

      amount = DepreciationCalculator.max(
        0n,
        DepreciationCalculator.min(cost, (cost * BigInt(elapsed)) / 36n) - accumulated,
      )
    } else {
      const computed = DepreciationCalculator.decliningOrStraight(input, start, range)

      if (!computed) {
        return new ConflictError("fixed_asset_amount_out_of_range")
      }

      amount = computed.amount
      revised = computed.revised
    }

    amount = DepreciationCalculator.min(amount, limit - accumulated)

    const after = accumulated + amount

    if (after > BigInt(Number.MAX_SAFE_INTEGER)) {
      return new ConflictError("fixed_asset_amount_out_of_range")
    }

    return {
      from_month: start.from,
      to_month: through,
      fiscal_year: { starts_on: year.starts_on, ends_on: year.ends_on },
      amount_yen: Number(amount),
      accumulated_yen: Number(after),
      fy_accumulated_before_yen: start.before,
      revised_base_yen: revised,
      elapsed_months: elapsed,
      book_after_yen: Number(cost - after),
      cost_yen: Number(cost),
    }
  }

  /** 12か月の次の事業年度。 */
  static followingFiscalYear(year: FiscalYear): FiscalYear {
    const starts = fixedAssetMonthRules.nextDay(year.ends_on)

    return {
      starts_on: starts,
      ends_on: fixedAssetMonthRules.lastDayOf(
        fixedAssetMonthRules.monthFromIndex(
          fixedAssetMonthRules.monthIndex(fixedAssetMonthRules.monthOf(starts)) + 11,
        ),
      ),
    }
  }

  /**
   * 記録した後の事業年度ごとの償却の予定。`first` の事業年度の最後の月まで計算し、その後は12か月の事業年度が
   * 続くとみなす。償却を終えたか `years` に達したら止める。保存はしない。
   */
  static projectDepreciation(
    input: Readonly<{
      content: DepreciableAsset
      rule: FixedAssetRule
      last: DepreciationState | null
      first: FiscalYear
      years: number
    }>,
  ): DepreciationLine[] | ConflictError {
    const lines: DepreciationLine[] = []
    let last = input.last
    let year = input.first

    for (let index = 0; index < input.years; index++) {
      const range = fixedAssetMonthRules.fiscalYearRange(year)

      if (!range) {
        return new ConflictError("fixed_asset_month_outside_year")
      }

      const line = DepreciationCalculator.computeDepreciation({
        ...input,
        last,
        fiscalYear: year,
        through: range.last,
      })

      if (line instanceof ApplicationError) {
        return line
      }

      if (line) {
        lines.push(line)
        last = line

        if (line.book_after_yen <= input.rule.residual_yen) {
          break
        }
      } else if (last && last.book_after_yen <= input.rule.residual_yen) {
        break
      }

      year = DepreciationCalculator.followingFiscalYear(year)
    }

    return lines
  }
}
