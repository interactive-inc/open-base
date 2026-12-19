import { calculateInvoiceTax } from "@open-base/core/accounting/tax/domain/policies/calculate-invoice-tax.policy"
import {
  determineDeduction,
  selectCapVersion,
  selectDeductionVersion,
} from "@open-base/core/accounting/tax/domain/policies/determine-deduction.policy"
import { selectTaxRateVersion } from "@open-base/core/accounting/tax/domain/policies/resolve-tax-rate.policy"
import { invoiceTaxInputSchema } from "@open-base/core/accounting/tax/domain/schemas/tax-line.schema"
import { taxDeductionInputSchema } from "@open-base/core/accounting/tax/domain/schemas/tax-deduction-input.schema"

/**
 * 請求と仕訳から使う税額の計算。DBを使わない純粋な計算で、入力を検証してから規則の版で計算する。
 * 結果に当てた規則の版と根拠の日付が入るので、呼び出し側は結果をそのまま記録に固定する。
 * 規則の版を足しても、記録に固定した税額は変わらない。
 */
export function openTaxCalculator() {
  return {
    /** 一枚の請求書の、税率ごとの対価の合計と税額。 */
    invoice(input: unknown) {
      const parsed = invoiceTaxInputSchema.safeParse(input)
      return parsed.success ? calculateInvoiceTax(parsed.data) : ("tax_input_invalid" as const)
    },
    /** 一つの仕入の控除できる割合。相手の登録の有無は取引の日付で判定した結果を渡す。 */
    deduction(input: unknown) {
      const parsed = taxDeductionInputSchema.safeParse(input)
      return parsed.success ? determineDeduction(parsed.data) : ("tax_input_invalid" as const)
    },
    /** 取引の日付と課税期間の初日で選ぶ規則の版。版の無い日付はnull。 */
    rules(on: string, periodStartsOn: string = on) {
      return {
        rate: selectTaxRateVersion(on),
        deduction: selectDeductionVersion(on),
        cap: selectCapVersion(periodStartsOn),
      }
    },
  }
}
