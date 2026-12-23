import { ConflictError } from "@open-base/core/lib/errors"
import type { AccountChangeValue } from "@open-base/core/accounting/journal/domain/values/account-change.value"

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: AccountChangeValue
}>

/**
 * 勘定科目の版。登録した版は変えず、名称、有効期間、補助科目の変更と取消を新しい版として足す。
 * 取消は、計上した明細がその科目を使っていればデータベースが拒否する。
 */
export class JournalAccountEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。同じ番号の、取り消していない科目があれば登録できない。 */
  static open(command: AccountChangeValue, context: Readonly<{ codeTaken: boolean }>) {
    if (command.expected_revision !== 0) {
      return new ConflictError("journal_account_revision_conflict")
    }

    if (context.codeTaken) {
      return new ConflictError("journal_account_code_taken")
    }

    if (command.change.type !== "registered") {
      return new ConflictError("invalid_journal_account_transition")
    }

    return new JournalAccountEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.expected_revision + 1
  }

  /** 次の版。 */
  change(command: AccountChangeValue) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("journal_account_revision_conflict")
    }

    if (this.version.status === "voided") {
      return new ConflictError("journal_account_voided")
    }

    if (command.id !== this.id || !this.allows(command)) {
      return new ConflictError("invalid_journal_account_transition")
    }

    return new JournalAccountEntity({ version: command })
  }

  /** 変更の版は番号と区分を変えず、使っていた補助科目の番号を消さない。 */
  private allows(command: AccountChangeValue) {
    if (command.code !== this.version.code || command.category !== this.version.category) {
      return false
    }

    switch (command.change.type) {
      case "registered":
        return false
      case "updated":
        return command.keepsSubAccountsOf(this.version)
      case "voided":
        return command.hasSameContent(this.version)
    }
  }
}
