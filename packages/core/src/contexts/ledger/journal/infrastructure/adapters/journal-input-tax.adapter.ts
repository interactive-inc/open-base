import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SeparateInputTaxService } from "@open-base/core/ledger/journal/domain/services/separate-input-tax.service"
import type { EntryChangeValue } from "@open-base/core/ledger/journal/domain/values/entry-change.value"
import { JournalTaxAdapter } from "@open-base/core/ledger/journal/infrastructure/adapters/journal-tax.adapter"
import { TaxCalculator } from "@open-base/core/tax/tax/interface/operations/tax-calculator"
import { TaxRegistrations } from "@open-base/core/tax/tax/interface/operations/tax-registrations"

type Ratio = Readonly<{ numerator: number; denominator: number }>

type Props = Readonly<{
  entry: EntryChangeValue
  /** 仮払消費税の科目。 */
  account: string
  /** 元の記録に固定した、課税の組ごとの控除の割合。無ければ、取引先の登録を取引の日付で調べて求める。 */
  deductions:
    | readonly Readonly<{
        portions: readonly Readonly<{ inclusive_minor: number; ratio: Ratio }>[]
      }>[]
    | null
}>

/** 税込で起こした仕入の下書きの税額と控除の割合を求め、控除できる分を仮払消費税へ分ける。 */
export class JournalInputTaxAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const tax = await new JournalTaxAdapter(this.c).execute({ entry: props.entry })

    if (tax instanceof ApplicationError) {
      return tax
    }

    if (!tax?.debit) {
      return props.entry
    }

    const groups = tax.debit.groups.filter((group) => group.kind === "taxable")

    const deductions = props.deductions ?? (await this.deductionsOf(props.entry, groups))

    if (deductions instanceof ApplicationError) {
      return deductions
    }

    return new SeparateInputTaxService().separateInputTax({
      entry: props.entry,
      groups,
      deductions,
      account: props.account,
    })
  }

  /** 登録の無い相手の年間の上限は、仕入の累計を持つ台帳が無いので数えない。 */
  private async deductionsOf(
    entry: EntryChangeValue,
    groups: readonly Readonly<{ total_minor: number; lines: readonly number[] }>[],
  ) {
    const deductions = []

    for (const group of groups) {
      const tax = entry.lines[group.lines[0] ?? -1]?.tax

      if (!tax) {
        return new ConflictError("journal_tax_invalid")
      }

      const supplier = entry.counterparty
        ? await new TaxRegistrations(this.c).supplierOn(entry.counterparty.id, tax.taxed_on)
        : null

      const result = new TaxCalculator().deduction({
        category: tax.category,
        taxed_on: tax.taxed_on,
        inclusive_minor: group.total_minor,
        supplier: supplier?.supplier ?? "unregistered",
        records_kept: true,
        period: { starts_on: tax.taxed_on, prior_inclusive_minor: 0 },
      })

      if (result instanceof ApplicationError) {
        return new ConflictError("journal_tax_invalid", undefined, { cause: result })
      }

      deductions.push(result)
    }

    return deductions
  }
}
