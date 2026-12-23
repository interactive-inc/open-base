import { UnprocessableError } from "@open-base/core/lib/errors"
import { InvoiceTaxCalculator } from "@open-base/core/accounting/tax/lib/consumption-tax/calculate-invoice-tax"
import { TaxDeductionCalculator } from "@open-base/core/accounting/tax/lib/consumption-tax/determine-deduction"
import { TaxRateResolver } from "@open-base/core/accounting/tax/lib/consumption-tax/resolve-tax-rate"
import { taxLineRules } from "@open-base/core/accounting/tax/lib/consumption-tax/tax-line-rules"
import { taxDeductionInputRules } from "@open-base/core/accounting/tax/lib/consumption-tax/tax-deduction-input-rules"

/**
 * 請求と仕訳から使う税額の計算。DBを使わない純粋な計算で、入力を検証してから規則の版で計算する。
 * 結果に当てた規則の版と根拠の日付が入るので、呼び出し側は結果をそのまま記録に固定する。
 * 規則の版を足しても、記録に固定した税額は変わらない。
 */
export class TaxCalculator {
  /** 一枚の請求書の、税率ごとの対価の合計と税額。 */
  invoice(input: unknown) {
    const parsed = taxLineRules.invoiceTaxInputSchema.safeParse(input)

    return parsed.success
      ? InvoiceTaxCalculator.calculateInvoiceTax(parsed.data)
      : new UnprocessableError("tax_input_invalid")
  }

  /** 一つの仕入の控除できる割合。相手の登録の有無は取引の日付で判定した結果を渡す。 */
  deduction(input: unknown) {
    const parsed = taxDeductionInputRules.taxDeductionInputSchema.safeParse(input)

    return parsed.success
      ? TaxDeductionCalculator.determineDeduction(parsed.data)
      : new UnprocessableError("tax_input_invalid")
  }

  /** 取引の日付と課税期間の初日で選ぶ規則の版。版の無い日付はnull。 */
  rules(on: string, periodStartsOn: string = on) {
    return {
      rate: TaxRateResolver.selectTaxRateVersion(on),
      deduction: TaxDeductionCalculator.selectDeductionVersion(on),
      cap: TaxDeductionCalculator.selectCapVersion(periodStartsOn),
    }
  }
}
