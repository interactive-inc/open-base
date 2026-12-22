import { ConflictError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { EntryChangeValue } from "@open-base/core/accounting/journal/domain/values/entry-change.value"

type Entry = Pick<
  EntryChangeValue,
  "id" | "lines" | "counterparty" | "tax" | "corrects" | "status" | "change"
>

/** 訂正する元の仕訳の最新の版と、取消の仕訳を既に計上したか。 */
export type JournalCorrectionTarget = Readonly<{ snapshot: Entry; reversed: boolean }>

export class CheckEntryCorrectionService {
  /** 取消の仕訳は、元の仕訳の各行を同じ順に貸借だけ入れ替え、取引先と税の設定を変えない。 */
  private static mirrors(original: Entry, reversal: Entry) {
    return (
      original.lines.length === reversal.lines.length &&
      original.lines.every((line, index) =>
        sameJson(
          { ...line, side: line.side === "debit" ? "credit" : "debit" },
          reversal.lines[index],
        ),
      ) &&
      original.counterparty?.id === reversal.counterparty?.id &&
      sameJson(original.tax, reversal.tax)
    )
  }

  /**
   * 計上した仕訳の訂正を確かめる。取消の仕訳は計上した元の仕訳を一度だけ打ち消し、取消の仕訳そのものは
   * 取り消さない。新しい仕訳は、元の仕訳の取消を計上した後に計上できる。
   */
  checkEntryCorrection(entry: Entry, target: JournalCorrectionTarget | null): ConflictError | null {
    const corrects = entry.corrects

    if (corrects === null) {
      return null
    }

    const original = target?.snapshot

    if (!original || original.id === entry.id || original.status !== "posted") {
      return new ConflictError("journal_correction_invalid")
    }

    if (corrects.kind === "reversal") {
      return original.corrects?.kind !== "reversal" &&
        !target.reversed &&
        CheckEntryCorrectionService.mirrors(original, entry)
        ? null
        : new ConflictError("journal_correction_invalid")
    }

    return entry.change.type === "posted" && !target.reversed
      ? new ConflictError("journal_replacement_unreversed")
      : null
  }
}
