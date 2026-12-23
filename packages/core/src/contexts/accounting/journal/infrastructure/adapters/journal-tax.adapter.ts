import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { EntryChangeValue } from "@open-base/core/accounting/journal/domain/values/entry-change.value"
import type { JournalTaxResult } from "@open-base/core/accounting/journal/lib/journal-tax-rules"
import { TaxCalculator } from "@open-base/core/accounting/tax/interface/operations/tax-calculator"
import { TaxRegistrations } from "@open-base/core/accounting/tax/interface/operations/tax-registrations"

type Props = Readonly<{ entry: EntryChangeValue }>

/**
 * 仕訳の課税の行の税額を計算する。借方と貸方の課税の行を、それぞれ一枚の請求書と同じく税率ごとに一回だけ
 * 端数処理する。端数処理を省いた仕訳は自社の登録情報の端数処理を使う。税の指定の無い仕訳は null。
 */
export class JournalTaxAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<JournalTaxResult | null | ConflictError> {
    if (props.entry.tax === null) {
      return null
    }

    const self =
      props.entry.tax.rounding === null ? await new TaxRegistrations(this.c).self() : null

    const rounding = props.entry.tax.rounding ?? self?.invoice_rounding ?? null

    if (rounding === null) {
      return new ConflictError("journal_tax_rounding_unset")
    }

    const debit = this.calculate(props.entry, "debit", props.entry.tax.price_basis, rounding)

    if (debit instanceof ApplicationError) {
      return debit
    }

    const credit = this.calculate(props.entry, "credit", props.entry.tax.price_basis, rounding)

    if (credit instanceof ApplicationError) {
      return credit
    }

    return {
      price_basis: props.entry.tax.price_basis,
      rounding,
      rounding_source: self ? "profile" : "entry",
      profile: self?.profile ?? null,
      debit,
      credit,
    }
  }

  /** 借方か貸方の課税の行をまとめて計算し、行の番号を仕訳の行の番号に戻す。 */
  private calculate(
    entry: EntryChangeValue,
    side: "debit" | "credit",
    priceBasis: JournalTaxResult["price_basis"],
    rounding: JournalTaxResult["rounding"],
  ) {
    const taxed = entry.lines.flatMap((line, index) =>
      line.side === side && line.tax !== null ? [{ line, index }] : [],
    )

    if (taxed.length === 0) {
      return null
    }

    const result = new TaxCalculator().invoice({
      currency: "JPY",
      price_basis: priceBasis,
      rounding,
      lines: taxed.map((item) => ({ amount_minor: item.line.amount_minor, ...item.line.tax })),
    })

    if (result instanceof ApplicationError) {
      return new ConflictError("journal_tax_invalid", undefined, { cause: result })
    }

    const at = (position: number) => taxed[position]?.index ?? -1

    return {
      consideration_minor: result.consideration_minor,
      tax_minor: result.tax_minor,
      total_minor: result.total_minor,
      groups: result.groups.map((group) => ({ ...group, lines: group.lines.map(at) })),
      lines: result.lines.map((line) => ({ ...line, index: at(line.index) })),
      rule_versions: [...result.rule_versions],
    }
  }
}
