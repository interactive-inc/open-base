import { ConflictError } from "@open-base/core/lib/errors"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { AccountChangeValue } from "@open-base/core/accounting/journal/domain/values/account-change.value"
import { journalFieldRules } from "@open-base/core/accounting/journal/lib/journal-field-rules"

export type JournalAccountSnapshot = Readonly<{
  id: string
  expected_revision: number
  code: string
  name: string
  category: "asset" | "liability" | "equity" | "revenue" | "expense"
  valid_from: string
  valid_until: string | null
  sub_accounts: { code: string; name: string; valid_from: string; valid_until: string | null }[]
  status: "active" | "voided"
  change: { type: "registered" } | { type: "updated" } | { type: "voided" }
  reason: string
}>
function contentOf(source: AccountChangeValue) {
  const rest = omitKeys(source, ["expected_revision", "status", "change", "reason"])

  return rest
}

/** 変更の版は番号と区分を変えず、使っていた補助科目の番号を消さない。 */
function allowsTransition(previous: JournalAccountSnapshot, next: AccountChangeValue) {
  if (previous.code !== next.code || previous.category !== next.category) {
    return false
  }
  switch (next.change.type) {
    case "registered":
      return false
    case "updated": {
      const codes = new Set(next.sub_accounts.map((sub) => sub.code))
      return previous.sub_accounts.every((sub) => codes.has(sub.code))
    }
    case "voided":
      return sameJson(contentOf(previous), contentOf(next))
  }
}

type Props = Readonly<{
  id: string
  expectedRevision: number
  code: string
  name: string
  category: "asset" | "liability" | "equity" | "revenue" | "expense"
  validFrom: string
  validUntil: string | null
  subAccounts: {
    code: string
    name: string
    valid_from: string
    valid_until: string | null
  }[]
  status: "active" | "voided"
  change: { type: "registered" } | { type: "updated" } | { type: "voided" }
  reason: string
}>

/**
 * 勘定科目の版。登録した版は変えず、名称、有効期間、補助科目の変更と取消を新しい版として足す。
 * 取消は、計上した明細がその科目を使っていればデータベースが拒否する。
 */
export class JournalAccountEntity {
  readonly id
  readonly expectedRevision
  readonly code
  readonly name
  readonly category
  readonly validFrom
  readonly validUntil
  readonly subAccounts
  readonly status
  readonly change
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.code = props.code
    this.name = props.name
    this.category = props.category
    this.validFrom = props.validFrom
    this.validUntil = props.validUntil
    this.subAccounts = props.subAccounts
    this.status = props.status
    this.change = props.change
    this.reason = props.reason
    Object.freeze(this)
  }

  /** 現在の状態から履歴に残す業務項目だけを取り出す。 */
  toSnapshot() {
    return {
      id: this.id,
      expected_revision: this.expectedRevision,
      code: this.code,
      name: this.name,
      category: this.category,
      valid_from: this.validFrom,
      valid_until: this.validUntil,
      sub_accounts: this.subAccounts,
      status: this.status,
      change: this.change,
      reason: this.reason,
    }
  }

  /** 科目と補助科目がその日に使えるか。取り消した科目は使えない。 */
  static usableOn(account: JournalAccountSnapshot, subAccountCode: string | null, on: string) {
    if (account.status !== "active" || !journalFieldRules.isValidOn(account, on)) {
      return false
    }

    if (subAccountCode === null) {
      return true
    }

    const sub = account.sub_accounts.find((item) => item.code === subAccountCode)

    return sub !== undefined && journalFieldRules.isValidOn(sub, on)
  }

  static change(
    previous: JournalAccountSnapshot | null,
    input: AccountChangeValue,
    context: Readonly<{ codeTaken: boolean }>,
  ): JournalAccountEntity | ConflictError {
    const next = new AccountChangeValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("journal_account_revision_conflict")
    }

    if (previous?.status === "voided") {
      return new ConflictError("journal_account_voided")
    }

    if (previous && previous.id !== next.id) {
      return new ConflictError("invalid_journal_account_transition")
    }

    if (!previous && context.codeTaken) {
      return new ConflictError("journal_account_code_taken")
    }

    const allowed = previous ? allowsTransition(previous, next) : next.change.type === "registered"

    if (!allowed) {
      return new ConflictError("invalid_journal_account_transition")
    }

    return new JournalAccountEntity({
      id: next.id,
      expectedRevision: next.expected_revision,
      code: next.code,
      name: next.name,
      category: next.category,
      validFrom: next.valid_from,
      validUntil: next.valid_until,
      subAccounts: next.sub_accounts,
      status: next.status,
      change: next.change,
      reason: next.reason,
    })
  }
}
