import { ConflictError } from "@open-base/core/lib/errors"
import type { EntryChangeValue } from "@open-base/core/accounting/journal/domain/values/entry-change.value"
import type { JournalTaxResultValue } from "@open-base/core/accounting/journal/domain/values/journal-tax-result.value"

export class ReconcileEntryTaxService {
  /**
   * 計算した税額と仕訳の明細を照合する。借方と貸方のそれぞれで、計算に使った行が課税の行と一致し、
   * 税抜なら消費税の行の合計が計算した税額と等しく、税込なら課税の行の合計が税込の対価と等しい。
   */
  reconcileEntryTax(entry: EntryChangeValue, result: JournalTaxResultValue | null) {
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

    return this.isSideReconciled(entry, "debit", result.debit) &&
      this.isSideReconciled(entry, "credit", result.credit)
      ? null
      : new ConflictError("journal_tax_mismatch")
  }

  private isSideReconciled(
    entry: EntryChangeValue,
    name: "debit" | "credit",
    side: JournalTaxResultValue["debit"],
  ) {
    const taxed = entry.taxedLines(name)

    if (side === null || taxed.length === 0) {
      return side === null && taxed.length === 0 && !entry.hasTaxLine(name)
    }

    const matched =
      side.lines.length === taxed.length &&
      side.lines.every((line, position) => {
        const source = taxed[position]

        return (
          line.index === source?.index &&
          source.tax.category === line.category &&
          source.tax.taxed_on === line.taxed_on &&
          source.tax.date_basis === line.date_basis
        )
      })

    const base = taxed.reduce((sum, line) => sum + BigInt(line.amount_minor), 0n)

    return (
      matched &&
      (entry.tax?.price_basis === "exclusive"
        ? base === BigInt(side.consideration_minor) &&
          entry.recordedTax(name) === BigInt(side.tax_minor)
        : base === BigInt(side.total_minor) && entry.recordedTax(name) === 0n)
    )
  }
}
