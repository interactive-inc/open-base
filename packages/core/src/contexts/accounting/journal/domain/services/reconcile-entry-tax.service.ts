import { ConflictError } from "@open-base/core/lib/errors"
import type { EntryChangeValue } from "@open-base/core/accounting/journal/domain/values/entry-change.value"
import { journalFieldRules } from "@open-base/core/accounting/journal/lib/journal-field-rules"
import type { JournalTaxResult } from "@open-base/core/accounting/journal/lib/journal-tax-rules"

export class ReconcileEntryTaxService {
  private static readonly SIDES = ["debit", "credit"] as const

  /**
   * 計算した税額と仕訳の明細を照合する。借方と貸方のそれぞれで、計算に使った行が課税の行と一致し、
   * 税抜なら消費税の行の合計が計算した税額と等しく、税込なら課税の行の合計が税込の対価と等しい。
   */
  reconcileEntryTax(
    entry: EntryChangeValue,
    result: JournalTaxResult | null,
  ): ConflictError | null {
    if (entry.tax === null) {
      return result === null ? null : new ConflictError("journal_tax_mismatch")
    }

    if (
      result === null ||
      result.price_basis !== entry.tax.price_basis ||
      (entry.tax.rounding === null) !== (result.rounding_source === "profile") ||
      (result.rounding_source === "profile") !== (result.profile !== null) ||
      (entry.tax.rounding !== null && entry.tax.rounding !== result.rounding)
    ) {
      return new ConflictError("journal_tax_mismatch")
    }

    for (const name of ReconcileEntryTaxService.SIDES) {
      const taxed = entry.lines.flatMap((line, index) =>
        line.side === name && line.tax !== null ? [index] : [],
      )

      const taxLines = entry.lines.filter((line) => line.side === name && line.role === "tax")
      const side = result[name]

      if (taxed.length === 0) {
        if (side !== null || taxLines.length > 0) {
          return new ConflictError("journal_tax_mismatch")
        }

        continue
      }

      if (side === null) {
        return new ConflictError("journal_tax_mismatch")
      }

      const matched =
        side.lines.length === taxed.length &&
        side.lines.every((line, position) => {
          const source = entry.lines[taxed[position] ?? -1]

          return (
            line.index === taxed[position] &&
            source?.tax?.category === line.category &&
            source.tax.taxed_on === line.taxed_on &&
            source.tax.date_basis === line.date_basis
          )
        })

      if (!matched) {
        return new ConflictError("journal_tax_mismatch")
      }

      const base = journalFieldRules.sumMinor(
        taxed.map((index) => entry.lines[index]?.amount_minor ?? 0),
      )

      const recorded = journalFieldRules.sumMinor(taxLines.map((line) => line.amount_minor))

      const balanced =
        entry.tax.price_basis === "exclusive"
          ? base === BigInt(side.consideration_minor) && recorded === BigInt(side.tax_minor)
          : base === BigInt(side.total_minor) && recorded === 0n

      if (!balanced) {
        return new ConflictError("journal_tax_mismatch")
      }
    }

    return null
  }
}
