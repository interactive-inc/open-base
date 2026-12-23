import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { ExpenseRepository } from "@open-base/core/accounting/expense/infrastructure/repositories/expense.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ExpenseTaxAdapter } from "@open-base/core/accounting/expense/infrastructure/adapters/expense-tax.adapter"
import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import type { SubmissionEvidence } from "@open-base/core/system/workflow/domain/values/submission-evidence.value"
import { ExpenseJournal } from "@open-base/core/accounting/expense/domain/services/expense-journal.service"
import { ExpenseEntity } from "@open-base/core/accounting/expense/domain/entities/expense.entity"

type Deps = Readonly<{
  expenseRepository: ExpenseRepository
  expenseTaxAdapter: ExpenseTaxAdapter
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
  /** 申請番号から読んだ申請と判断。読めなければその失敗、承認の要らない変更なら null。 */
  submission: SubmissionEvidence | ApplicationError | null
  /** 登録の無い相手からの仕入の上限を数える、課税期間の初日の月日。決めていなければ null。 */
  taxPeriodStart: string | null
  /** 下書きと訂正の版で取引先を指すとき、支払った日に仕入先として有効か。 */
  isSupplierActive: boolean
  /** 下書きと訂正の版で取引先を指すとき、取引先の名称と版が最新か。 */
  isSupplierCurrent: boolean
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
      "submission",
      "taxPeriodStart",
      "isSupplierActive",
      "isSupplierCurrent",
      "journal",
    ])

    const loaded = await this.deps.expenseRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(ExpenseEntity.commandOf(loaded.replay.snapshot), command)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest ? loaded.latest.expected_revision + 1 : 0) !== props.expected_revision) {
      return new ConflictError("expense_revision_conflict")
    }

    const drafting = props.change.type === "drafted" || props.change.type === "revised"

    const drafted = drafting
      ? await this.deps.expenseTaxAdapter.execute({
          expense: command,
          taxPeriodStart: props.taxPeriodStart,
        })
      : null

    if (drafted instanceof ApplicationError) {
      return drafted
    }

    const approving = props.change.type === "approved" || props.change.type === "voided"
    const author = props.change.type === "approved" ? loaded.latest?.prepared_by : props.accountId

    const approval =
      approving && loaded.latest && loaded.recordedAt && author
        ? ApprovedSubmission.verify({
            submission: props.submission,
            author,
            submittedAt: loaded.recordedAt,
            procedure: props.procedure,
          })
        : null

    if (approval instanceof UnavailableError) {
      return new UnavailableError("expense_approval_unavailable", undefined, {
        cause: approval,
      })
    }

    if (approval instanceof ApplicationError) {
      return new ConflictError("expense_approval_invalid", undefined, { cause: approval })
    }

    const corrected =
      props.change.type === "drafted" && props.corrects
        ? await this.deps.expenseRepository.findCorrected(props.corrects.expense_id)
        : null

    const expense = ExpenseEntity.change(loaded.latest, command, {
      accountId: props.accountId,
      employeeId: props.employeeId,
      today: props.today,
      settles: props.settles,
      approval,
      drafting: drafted,
      corrected,
    })

    if (expense instanceof ApplicationError) {
      return expense
    }

    const checksSupplier = expense.checksPayee && expense.payee.counterparty !== null

    if (checksSupplier && !props.isSupplierActive) {
      return new ConflictError("expense_supplier_inactive")
    }

    if (checksSupplier && !props.isSupplierCurrent) {
      return new ConflictError("expense_supplier_outdated")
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
