import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { ExpenseRepository } from "@open-base/core/accounting/expense/infrastructure/repositories/expense.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CalculateExpenseTax } from "@open-base/core/accounting/expense/interface/queries/calculate-expense-tax"
import type { IsCustomerVersionCurrent } from "@open-base/core/external/counterparty/interface/queries/is-customer-version-current"
import type { IsPartyActive } from "@open-base/core/external/counterparty/interface/queries/is-party-active"
import type { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { ExpenseJournal } from "@open-base/core/accounting/expense/domain/services/expense-journal.service"
import { ExpenseEntity } from "@open-base/core/accounting/expense/domain/entities/expense.entity"

type Deps = Readonly<{
  expenseRepository: ExpenseRepository
  approval: VerifyApprovedSubmission
  calculateExpenseTax: CalculateExpenseTax
  isPartyActive: IsPartyActive
  isCustomerVersionCurrent: IsCustomerVersionCurrent
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  spent_on: string
  payee: {
    name: string
    registration_number: string | null
    counterparty: { id: string; revision: number; name: string } | null
  }
  purpose: string
  account_code: string | null
  lines: {
    category: string
    amount_minor: number
    stated_tax_minor: number | null
    transitional: Record<string, string> | null
  }[]
  evidence: {
    attachment_id: string
    sha256: string
    file_name: string
    content_type: string
    byte_size: number
    form: "electronic" | "scan"
    received_on: string
  }[]
  corrects: { expense_id: string } | null
  note: string | null
  status: "draft" | "voided" | "discarded" | "approved" | "reimbursed"
  change:
    | { type: "drafted" }
    | { type: "revised" }
    | { type: "approved"; application_number: number }
    | {
        type: "reimbursed"
        reimbursed_on: string
        method: "bank_transfer" | "cash" | "other"
        reference: string | null
      }
    | { type: "voided"; application_number: number }
    | { type: "discarded" }
  reason: string
  key: string
  accountId: string
  employeeId: string
  /** 会社の営業日。新しく足した証憑の入力の日にする。 */
  today: string
  /** 承認した経費の取消と払い戻しの記録をする権限を持つか。 */
  settles: boolean
  procedure: string | undefined
  at: Date
  /** 登録の無い相手からの仕入の上限を数える、課税期間の初日の月日。決めていなければ null。 */
  taxPeriodStart: string | null
  /** 承認と払い戻しの版で作る仕訳の下書きの識別子と勘定科目。仕訳の勘定科目を設定していなければ null。 */
  journal: {
    entryId: string
    accounts: { expense: string; payable: string; cash: string }
  } | null
}>

/** 経費の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。 */
export class RecordExpense {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = omitKeys(props, [
      "key",
      "accountId",
      "employeeId",
      "today",
      "settles",
      "procedure",
      "at",
      "taxPeriodStart",
      "journal",
    ])

    const loaded = await this.deps.expenseRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    const recordedAt = loaded.recordedAt

    if (replay) {
      return sameJson(ExpenseEntity.commandOf(replay.snapshot), command)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((latest ? latest.expected_revision + 1 : 0) !== props.expected_revision) {
      return new ConflictError("expense_revision_conflict")
    }

    const change = props.change
    const drafting = change.type === "drafted" || change.type === "revised"

    const drafted = drafting
      ? await this.deps.calculateExpenseTax.execute({
          expense: command,
          taxPeriodStart: props.taxPeriodStart,
        })
      : null

    if (drafted instanceof ApplicationError) {
      return drafted
    }

    const approving = change.type === "approved" || change.type === "voided"
    const author = change.type === "approved" ? latest?.prepared_by : props.accountId

    const authorization =
      approving && latest && recordedAt && author
        ? await this.deps.approval.execute({
            number: change.application_number,
            author,
            submittedAt: recordedAt,
            procedure: props.procedure,
            accountId: props.accountId,
            at: props.at,
          })
        : null

    if (authorization instanceof UnavailableError) {
      return new UnavailableError("expense_approval_unavailable", undefined, {
        cause: authorization,
      })
    }

    if (authorization instanceof ApplicationError) {
      return new ConflictError("expense_approval_invalid", undefined, { cause: authorization })
    }

    const corrected =
      change.type === "drafted" && props.corrects
        ? await this.deps.expenseRepository.findCorrected(props.corrects.expense_id)
        : null

    const expense = ExpenseEntity.change(latest, command, {
      accountId: props.accountId,
      employeeId: props.employeeId,
      today: props.today,
      settles: props.settles,
      approval: authorization?.approval ?? null,
      drafting: drafted,
      corrected,
    })

    if (expense instanceof ApplicationError) {
      return expense
    }

    const supplier = expense.checksPayee ? expense.payee.counterparty : null

    if (supplier) {
      const isSupplierActive = await this.deps.isPartyActive.execute({
        id: supplier.id,
        role: "supplier",
        date: expense.spentOn,
      })

      if (!isSupplierActive) {
        return new ConflictError("expense_supplier_inactive")
      }

      const isSupplierCurrent = await this.deps.isCustomerVersionCurrent.execute({
        id: supplier.id,
        revision: supplier.revision,
        name: supplier.name,
      })

      if (!isSupplierCurrent) {
        return new ConflictError("expense_supplier_outdated")
      }
    }

    const entry = props.journal ? this.journalOf(expense, props.journal) : null

    return this.deps.expenseRepository.save(expense, props.key, entry)
  }

  /** 承認の版は経費の計上、払い戻しの版は未払金の支払の下書きを起こす。ほかの版では作らない。 */
  private journalOf(expense: ExpenseEntity, journal: NonNullable<Props["journal"]>) {
    if (expense.status === "approved") {
      return new ExpenseJournal().expense(expense, journal.accounts, journal.entryId)
    }

    if (expense.status === "reimbursed") {
      return new ExpenseJournal().reimbursement(expense, journal.accounts, journal.entryId)
    }

    return null
  }
}
