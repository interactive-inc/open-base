import { ConflictError } from "@open-base/core/lib/errors"
import type { EntryChangeValue } from "@open-base/core/accounting/journal/domain/values/entry-change.value"
import type { JournalAccountEntity } from "@open-base/core/accounting/journal/domain/entities/journal-account.entity"

export class CheckEntryAccountsService {
  /**
   * 各行の勘定科目と補助科目が、仕訳の日付に使えるかを確かめる。科目は取り消していない最新の版で
   * 照合し、計上の時はデータベースも同じ規則で拒否する。
   */
  checkEntryAccounts(entry: EntryChangeValue, accounts: readonly JournalAccountEntity[]) {
    const byCode = new Map(
      accounts
        .filter((account) => account.version.status === "active")
        .map((account) => [account.version.code, account.version]),
    )

    const usable = entry.lines.every((line) =>
      byCode.get(line.account_code)?.isUsableOn(line.sub_account_code, entry.entry_date),
    )

    return usable ? null : new ConflictError("journal_account_invalid")
  }
}
