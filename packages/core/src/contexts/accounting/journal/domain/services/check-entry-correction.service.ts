import { ConflictError } from "@open-base/core/lib/errors"
import type { EntryChangeValue } from "@open-base/core/accounting/journal/domain/values/entry-change.value"

/** 訂正する元の仕訳の最新の版と、取消の仕訳を既に計上したか。 */
type Target = Readonly<{ entry: EntryChangeValue; reversed: boolean }>

export class CheckEntryCorrectionService {
  /**
   * 計上した仕訳の訂正を確かめる。取消の仕訳は計上した元の仕訳を一度だけ打ち消し、取消の仕訳そのものは
   * 取り消さない。新しい仕訳は、元の仕訳の取消を計上した後に計上できる。
   */
  checkEntryCorrection(entry: EntryChangeValue, target: Target | null) {
    if (entry.corrects === null) {
      return null
    }

    if (!target || target.entry.id === entry.id || target.entry.status !== "posted") {
      return new ConflictError("journal_correction_invalid")
    }

    if (entry.corrects.kind === "reversal") {
      return target.entry.corrects?.kind !== "reversal" &&
        !target.reversed &&
        entry.mirrors(target.entry)
        ? null
        : new ConflictError("journal_correction_invalid")
    }

    return entry.change.type === "posted" && !target.reversed
      ? new ConflictError("journal_replacement_unreversed")
      : null
  }
}
