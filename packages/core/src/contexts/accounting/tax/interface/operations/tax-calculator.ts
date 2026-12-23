import { ApplicationError } from "@open-base/core/lib/errors"
import { TaxDeductionVersionValue } from "@open-base/core/accounting/tax/domain/values/tax-deduction-version.value"
import { TaxInvoiceValue } from "@open-base/core/accounting/tax/domain/values/tax-invoice.value"
import { TaxPurchaseValue } from "@open-base/core/accounting/tax/domain/values/tax-purchase.value"
import { TaxRateVersionValue } from "@open-base/core/accounting/tax/domain/values/tax-rate-version.value"
import { TaxUnregisteredCapValue } from "@open-base/core/accounting/tax/domain/values/tax-unregistered-cap.value"

/**
 * 請求と仕訳から使う税額の計算。DBを使わない純粋な計算で、入力を検証してから規則の版で計算する。
 * 結果に当てた規則の版と根拠の日付が入るので、呼び出し側は結果をそのまま記録に固定する。
 * 規則の版を足しても、記録に固定した税額は変わらない。
 */
export class TaxCalculator {
  /** 一枚の請求書の、税率ごとの対価の合計と税額。 */
  invoice(input: unknown) {
    const invoice = TaxInvoiceValue.from(input)

    return invoice instanceof ApplicationError ? invoice : invoice.calculate()
  }

  /** 一つの仕入の控除できる割合。相手の登録の有無は取引の日付で判定した結果を渡す。 */
  deduction(input: unknown) {
    const purchase = TaxPurchaseValue.from(input)

    return purchase instanceof ApplicationError ? purchase : purchase.deduct()
  }

  /** 仕入の控除を求めるのに要る課税期間が揃っているか。入口が計算の前に理由を分けて断るために使う。 */
  isPeriodGiven(
    input: Readonly<{
      taxed_on: string
      supplier: "registered" | "unregistered"
      period: Readonly<{ starts_on: string; prior_inclusive_minor: number }> | null
    }>,
  ) {
    return TaxPurchaseValue.isComplete(input)
  }

  /** 取引の日付と課税期間の初日で選ぶ規則の版。版の無い日付はnull。 */
  rules(on: string, periodStartsOn: string = on) {
    return {
      rate: TaxRateVersionValue.on(on),
      deduction: TaxDeductionVersionValue.on(on),
      cap: TaxUnregisteredCapValue.forPeriod(periodStartsOn),
    }
  }

  /** 公開した規則の全ての版。施行日の古い順。 */
  versions() {
    return {
      rates: TaxRateVersionValue.all,
      deductions: TaxDeductionVersionValue.all,
      caps: TaxUnregisteredCapValue.all,
    }
  }
}
