import {
  journalAccountCommandSchema,
  type JournalAccountCommand,
} from "@open-base/core/accounting/journal/domain/account-command"
import { isValidOn } from "@open-base/core/accounting/journal/domain/schemas/journal-field.schema"

export type JournalAccountSnapshot = JournalAccountCommand
export type JournalAccountFailure =
  | "journal_account_revision_conflict"
  | "journal_account_voided"
  | "journal_account_code_taken"
  | "invalid_journal_account_transition"

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

function contentOf({
  expected_revision: _r,
  status: _s,
  change: _c,
  reason: _x,
  ...rest
}: JournalAccountCommand) {
  return rest
}

/** 変更の版は番号と区分を変えず、使っていた補助科目の番号を消さない。 */
function allowsTransition(previous: JournalAccountSnapshot, next: JournalAccountCommand) {
  if (previous.code !== next.code || previous.category !== next.category) return false
  switch (next.change.type) {
    case "registered":
      return false
    case "updated": {
      const codes = new Set(next.sub_accounts.map((sub) => sub.code))
      return previous.sub_accounts.every((sub) => codes.has(sub.code))
    }
    case "voided":
      return same(contentOf(previous), contentOf(next))
  }
}

/**
 * 勘定科目の版。登録した版は変えず、名称、有効期間、補助科目の変更と取消を新しい版として足す。
 * 取消は、計上した明細がその科目を使っていればデータベースが拒否する。
 */
export class JournalAccountEntity {
  private constructor(readonly snapshot: Readonly<JournalAccountSnapshot>) {
    Object.freeze(this)
  }

  static change(
    previous: JournalAccountSnapshot | null,
    input: JournalAccountCommand,
    context: Readonly<{ codeTaken: boolean }>,
  ): JournalAccountEntity | JournalAccountFailure {
    const next = journalAccountCommandSchema.parse(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "journal_account_revision_conflict"
    if (previous?.status === "voided") return "journal_account_voided"
    if (previous && previous.id !== next.id) return "invalid_journal_account_transition"
    if (!previous && context.codeTaken) return "journal_account_code_taken"
    const allowed = previous ? allowsTransition(previous, next) : next.change.type === "registered"
    if (!allowed) return "invalid_journal_account_transition"
    return new JournalAccountEntity(next)
  }
}

/** 科目と補助科目がその日に使えるか。取り消した科目は使えない。 */
export function accountUsableOn(
  account: JournalAccountSnapshot,
  subAccountCode: string | null,
  on: string,
) {
  if (account.status !== "active" || !isValidOn(account, on)) return false
  if (subAccountCode === null) return true
  const sub = account.sub_accounts.find((item) => item.code === subAccountCode)
  return sub !== undefined && isValidOn(sub, on)
}
