import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { DepreciationLineValue } from "@open-base/core/accounting/fixed-asset/domain/values/depreciation-line.value"
import type { FixedAssetContentValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-content.value"
import { FixedAssetMonthValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-month.value"
import { FixedAssetRuleValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-rule.value"
import type { FixedAssetYearValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-year.value"

type Props = Readonly<{ content: FixedAssetContentValue; rule: FixedAssetRuleValue }>

/** この事業年度で償却を始める月と、そこまでに記録した額。 */
type Start = Readonly<{
  /** 期首までの償却累計額。 */
  before: number
  /** この事業年度に記録した額。 */
  inYear: number
  from: FixedAssetMonthValue
  revised: number | null
  elapsed: number | null
  /** 事業年度の初めの版で、200%定率法の改定償却率への切り替えを判定するか。 */
  decides: boolean
}>

/**
 * 規則を当てて償却を計算する資産。
 *
 * - 定額法は取得価額に償却率を、200%定率法は期首の帳簿価額に償却率を掛けた額を年の償却限度額にし、
 *   期首の帳簿価額に償却率を掛けた額が償却保証額（取得価額に保証率を掛けた額）を下回った事業年度から、
 *   その期首の帳簿価額（改定取得価額）に改定償却率を掛ける。供用した事業年度は供用の月から月割りにし、
 *   1か月未満は1か月に数える。事業年度の中では月の数で按分した累計から記録した額を引く。
 * - 一括償却資産は供用した事業年度の初めから数えた月の数を36で割った割合の累計、少額の資産は供用の月に
 *   取得価額の全額。
 * - 帳簿価額は備忘価額を下回らない。1円未満は切り捨てる。
 */
export class DepreciableAssetValue {
  readonly content
  readonly rule

  constructor(props: Props) {
    this.content = props.content
    this.rule = props.rule
    Object.freeze(this)
  }

  /** 内容に規則を当てる。当てられる規則が無ければ失敗を返す。 */
  static of(content: FixedAssetContentValue) {
    const rule = FixedAssetRuleValue.resolve(content)

    return rule instanceof ApplicationError ? rule : new DepreciableAssetValue({ content, rule })
  }

  /**
   * 事業年度の `through` の月までの償却。`last` は最後に記録した償却。前の事業年度の最後の月まで記録していない
   * 資産は、償却を終えていなければ計算しない。記録する月が無ければ null。
   */
  depreciate(
    last: DepreciationLineValue | null,
    year: FixedAssetYearValue,
    through: FixedAssetMonthValue,
  ) {
    if (!year.includes(through)) {
      return new ConflictError("fixed_asset_month_outside_year")
    }

    const start = this.startOf(last, year, through)

    if (start === null || start instanceof ApplicationError) {
      return start
    }

    const cost = BigInt(this.content.acquisition_cost_yen)
    const remaining = cost - BigInt(this.rule.residual_yen) - BigInt(start.before + start.inYear)

    if (remaining <= 0n) {
      return null
    }

    const computed = this.compute(start, year, through)

    if (!computed) {
      return new ConflictError("fixed_asset_amount_out_of_range")
    }

    const amount = computed.amount < remaining ? computed.amount : remaining
    const after = BigInt(start.before + start.inYear) + amount

    if (after > BigInt(Number.MAX_SAFE_INTEGER)) {
      return new ConflictError("fixed_asset_amount_out_of_range")
    }

    return new DepreciationLineValue({
      from_month: start.from.value,
      to_month: through.value,
      fiscal_year: { starts_on: year.starts_on, ends_on: year.ends_on },
      amount_yen: Number(amount),
      accumulated_yen: Number(after),
      fy_accumulated_before_yen: start.before,
      revised_base_yen: computed.revised,
      elapsed_months: computed.elapsed,
      book_after_yen: Number(cost - after),
      cost_yen: Number(cost),
    })
  }

  /**
   * 記録した後の事業年度ごとの償却の予定。`first` の事業年度の最後の月まで計算し、その後は12か月の事業年度が
   * 続くとみなす。償却を終えたか `years` に達したら止める。保存はしない。
   */
  project(last: DepreciationLineValue | null, first: FixedAssetYearValue, years: number) {
    const lines: DepreciationLineValue[] = []
    let year = first

    for (let index = 0; index < years; index++) {
      const line = this.depreciate(lines.at(-1) ?? last, year, year.last)

      if (line instanceof ApplicationError) {
        return line
      }

      if (line) {
        lines.push(line)
      }

      if (this.isFinishedAt(lines.at(-1) ?? last)) {
        break
      }

      year = year.following
    }

    return lines
  }

  /** 記録した償却累計額が、取得価額から備忘価額を除いた額に収まるか。 */
  covers(accumulatedYen: number) {
    return accumulatedYen <= this.content.acquisition_cost_yen - this.rule.residual_yen
  }

  private isFinishedAt(line: DepreciationLineValue | null) {
    return line !== null && line.book_after_yen <= this.rule.residual_yen
  }

  private startOf(
    last: DepreciationLineValue | null,
    year: FixedAssetYearValue,
    through: FixedAssetMonthValue,
  ) {
    if (last) {
      return this.startAfter(last, year, through)
    }

    return this.content.opening
      ? this.startFromOpening(this.content.opening, year)
      : this.startFromService(year, through)
  }

  /** 前の記録の続き。同じ事業年度なら次の月から、違えば期首から始める。 */
  private startAfter(
    last: DepreciationLineValue,
    year: FixedAssetYearValue,
    through: FixedAssetMonthValue,
  ): Start | ConflictError | null {
    if (last.fiscal_year.starts_on === year.starts_on) {
      if (last.fiscal_year.ends_on !== year.ends_on) {
        return new ConflictError("fixed_asset_year_mismatch")
      }

      if (last.to_month >= through.value) {
        return null
      }

      return {
        before: last.fy_accumulated_before_yen,
        inYear: last.yearAmount,
        from: last.nextMonth,
        revised: last.revised_base_yen,
        elapsed: last.elapsed_months,
        decides: false,
      }
    }

    if (last.fiscal_year.ends_on >= year.starts_on) {
      return new ConflictError("fixed_asset_year_mismatch")
    }

    const contiguous = last.closesYear && last.fiscal_year.nextStartsOn === year.starts_on

    if (!this.isFinishedAt(last) && !contiguous) {
      return new ConflictError("fixed_asset_year_unrecorded")
    }

    return {
      before: last.accumulated_yen,
      inYear: 0,
      from: year.first,
      revised: last.revised_base_yen,
      elapsed: last.elapsed_months,
      decides: true,
    }
  }

  /** 他の台帳から移した資産。期首の状態の日が事業年度の初日でなければ、前の年度を記録していないとみなす。 */
  private startFromOpening(
    opening: NonNullable<FixedAssetContentValue["opening"]>,
    year: FixedAssetYearValue,
  ): Start | ConflictError | null {
    if (opening.on.slice(0, 7) > year.last.value) {
      return null
    }

    if (opening.on !== year.starts_on) {
      return new ConflictError("fixed_asset_year_unrecorded")
    }

    return {
      before: opening.accumulated_yen,
      inYear: 0,
      from: year.first,
      revised: opening.revised_base_yen,
      elapsed: null,
      decides: true,
    }
  }

  private startFromService(
    year: FixedAssetYearValue,
    through: FixedAssetMonthValue,
  ): Start | ConflictError | null {
    if (this.serviceMonth.value > through.value) {
      return null
    }

    if (this.serviceMonth.value < year.first.value) {
      return new ConflictError("fixed_asset_year_unrecorded")
    }

    return {
      before: 0,
      inYear: 0,
      from: this.content.method === "lump_sum" ? year.first : this.serviceMonth,
      revised: null,
      elapsed: 0,
      decides: true,
    }
  }

  private get serviceMonth() {
    return FixedAssetMonthValue.of(this.content.service_started_on)
  }

  /** 備忘価額で止める前の償却額。率を当てられなければ null。 */
  private compute(start: Start, year: FixedAssetYearValue, through: FixedAssetMonthValue) {
    const cost = BigInt(this.content.acquisition_cost_yen)
    const accumulated = BigInt(start.before + start.inYear)

    switch (this.content.method) {
      case "immediate":
      case "immediate_sme":
        return { amount: cost - accumulated, revised: null, elapsed: null }
      case "lump_sum": {
        const elapsed = (start.elapsed ?? 0) + start.from.countTo(through)
        const share = (cost * BigInt(elapsed)) / 36n
        const amount = (share < cost ? share : cost) - accumulated

        return { amount: amount > 0n ? amount : 0n, revised: null, elapsed }
      }
      case "straight_line":
      case "declining_balance":
        return this.computeOverUsefulLife(start, year, through)
    }
  }

  /** 定額法と200%定率法の、この事業年度の償却限度額を月数で按分した `through` までの累計から、記録した額を引く。 */
  private computeOverUsefulLife(
    start: Start,
    year: FixedAssetYearValue,
    through: FixedAssetMonthValue,
  ) {
    const rates = this.rule.rates

    if (!rates) {
      return null
    }

    const declining = this.content.method === "declining_balance"
    const revised = declining ? this.revisedBaseOf(start, rates) : null
    const cost = BigInt(this.content.acquisition_cost_yen)
    const book = revised === null ? cost - BigInt(start.before) : BigInt(revised)
    const rate = revised === null ? rates.rate : (rates.revised ?? rates.rate)
    const begin = this.serviceMonth.value > year.first.value ? this.serviceMonth : year.first
    const total = BigInt(begin.countTo(year.last))

    const annual =
      ((declining ? book : cost) *
        BigInt(DepreciableAssetValue.adjust(rate, year.months)) *
        total) /
      (1000n * BigInt(year.months))

    const amount = (annual * BigInt(begin.countTo(through))) / total - BigInt(start.inYear)

    return { amount: amount > 0n ? amount : 0n, revised, elapsed: null }
  }

  /** 改定償却率に切り替えた資産の改定取得価額。切り替えていなければ null。 */
  private revisedBaseOf(start: Start, rates: NonNullable<FixedAssetRuleValue["rates"]>) {
    if (!start.decides || start.revised !== null || rates.guarantee === null) {
      return start.revised
    }

    const cost = BigInt(this.content.acquisition_cost_yen)
    const book = cost - BigInt(start.before)

    return book * BigInt(rates.rate) * 100n < cost * BigInt(rates.guarantee) ? Number(book) : null
  }

  /**
   * 1年未満の事業年度の率。年の率に月の数を掛けて12で割り（耐用年数省令5条2項、改定償却率は同条4項）、
   * 小数第3位未満を切り上げる。省令は端数の扱いを定めないので、切上げは条文で確かめていない。
   */
  private static adjust(rate: number, months: number) {
    return months === 12 ? rate : Math.floor((rate * months + 11) / 12)
  }
}
