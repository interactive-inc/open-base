import type { EntryChangeValue } from "@open-base/core/accounting/journal/domain/values/entry-change.value"
import {
  accountUsableOn,
  type JournalAccountSnapshot,
} from "@open-base/core/accounting/journal/domain/entities/journal-account.entity"

export class CheckEntryAccountsService {
  /**
   * 各行の勘定科目と補助科目が、仕訳の日付に使えるかを確かめる。科目は取り消していない最新の版で
   * 照合し、計上の時はデータベースも同じ規則で拒否する。
   */
  checkEntryAccounts(
    entry: Pick<EntryChangeValue, "entry_date" | "lines">,
    accounts: readonly JournalAccountSnapshot[],
  ): "journal_account_invalid" | null {
    const byCode = new Map(
      accounts
        .filter((account) => account.status === "active")
        .map((account) => [account.code, account]),
    )
    const usable = entry.lines.every((line) => {
      const account = byCode.get(line.account_code)
      return (
        account !== undefined && accountUsableOn(account, line.sub_account_code, entry.entry_date)
      )
    })
    return usable ? null : "journal_account_invalid"
  }
}
