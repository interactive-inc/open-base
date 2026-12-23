type Props = Readonly<{ starts_month: string; ends_month: string }>

/** 予算の年度。始まりの月から終わりの月までの1か月から12か月。登録した後は変えない。 */
export class BudgetFiscalYearValue {
  private static readonly MAX_MONTHS = 12
  private static readonly MONTH_PATTERN = /^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/

  readonly starts_month
  readonly ends_month

  constructor(props: Props) {
    this.starts_month = props.starts_month
    this.ends_month = props.ends_month

    if (!BudgetFiscalYearValue.isValid(props)) {
      throw new Error("invalid fiscal year")
    }

    Object.freeze(this)
  }

  /** 暦の月（`YYYY-MM`）の組で、1か月から12か月に収まるか。 */
  static isValid(props: Props) {
    if (
      !BudgetFiscalYearValue.MONTH_PATTERN.test(props.starts_month) ||
      !BudgetFiscalYearValue.MONTH_PATTERN.test(props.ends_month)
    ) {
      return false
    }

    const count =
      BudgetFiscalYearValue.serialOf(props.ends_month) -
      BudgetFiscalYearValue.serialOf(props.starts_month) +
      1

    return count >= 1 && count <= BudgetFiscalYearValue.MAX_MONTHS
  }

  /** 年度の各月。古い順。 */
  get months() {
    const start = BudgetFiscalYearValue.serialOf(this.starts_month)
    const end = BudgetFiscalYearValue.serialOf(this.ends_month)

    return Array.from({ length: end - start + 1 }, (_, index) => {
      const serial = start + index
      const month = String((serial % 12) + 1).padStart(2, "0")

      return `${Math.floor(serial / 12)}-${month}`
    })
  }

  /** 年度の初日。 */
  get startsOn() {
    return `${this.starts_month}-01`
  }

  /** 年度の末日。 */
  get endsOn() {
    const serial = BudgetFiscalYearValue.serialOf(this.ends_month)
    const last = new Date(Date.UTC(Math.floor(serial / 12), (serial % 12) + 1, 0))

    return `${this.ends_month}-${last.getUTCDate()}`
  }

  /** 同じ月を含むか。 */
  overlaps(other: BudgetFiscalYearValue) {
    return this.starts_month <= other.ends_month && other.starts_month <= this.ends_month
  }

  equals(other: BudgetFiscalYearValue) {
    return this.starts_month === other.starts_month && this.ends_month === other.ends_month
  }

  /** 西暦0年の1月から数えた月の番号。 */
  private static serialOf(month: string) {
    return Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1
  }
}
