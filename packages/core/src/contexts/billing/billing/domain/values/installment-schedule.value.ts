import { addMonths, lastDayOfMonth } from "@open-base/core/lib/utils"
import { z } from "zod"

const date = z.iso.date()
type Props = Readonly<{
  totalMinor: number
  count: number
  intervalMonths: number | null
  firstBillingOn: string
  firstDueOn: string | null
}>

/** 毎回の金額の端数は最終回へ。初回の期日を省いた場合は各請求の翌月末払い。 */
export class InstallmentScheduleValue {
  readonly totalMinor
  readonly count
  readonly intervalMonths
  readonly firstBillingOn
  readonly firstDueOn

  constructor(props: Props) {
    this.totalMinor = props.totalMinor
    this.count = props.count
    this.intervalMonths = props.intervalMonths
    this.firstBillingOn = props.firstBillingOn
    this.firstDueOn = props.firstDueOn

    Object.freeze(this)
  }

  /** 初日の応当日から各回を求める。日付や回数が不正なら予定を作らない。 */
  get installments() {
    if (
      !Number.isSafeInteger(this.totalMinor) ||
      this.totalMinor < 0 ||
      !Number.isSafeInteger(this.count) ||
      this.count < 1 ||
      (this.count === 1
        ? this.intervalMonths !== null
        : this.intervalMonths === null ||
          !Number.isSafeInteger(this.intervalMonths) ||
          this.intervalMonths < 1) ||
      !date.safeParse(this.firstBillingOn).success ||
      (this.firstDueOn !== null &&
        (!date.safeParse(this.firstDueOn).success || this.firstDueOn < this.firstBillingOn))
    ) {
      return null
    }

    // 期日が 4 桁の年を超える予定は、配列を確保する前に除く。
    const anchor = this.firstDueOn ?? this.firstBillingOn
    const monthsLeft = (9999 - Number(anchor.slice(0, 4))) * 12 + 12 - Number(anchor.slice(5, 7))
    const interval = this.intervalMonths ?? 0

    if ((this.count - 1) * interval + (this.firstDueOn === null ? 1 : 0) > monthsLeft) {
      return null
    }

    const each = Math.floor(this.totalMinor / this.count)

    return Array.from({ length: this.count }, (_, index) => {
      const months = index * interval
      const billingOn = addMonths(this.firstBillingOn, months)

      return {
        number: index + 1,
        billingOn,
        dueOn:
          this.firstDueOn === null
            ? lastDayOfMonth(billingOn, 1)
            : addMonths(this.firstDueOn, months),
        amountMinor: index === this.count - 1 ? this.totalMinor - each * index : each,
      }
    })
  }
}
