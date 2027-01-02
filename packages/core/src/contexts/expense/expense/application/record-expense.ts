import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { ExpenseRepository } from "@open-base/core/expense/expense/infrastructure/repositories/expense.repository"
import { sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ExpenseTaxAdapter } from "@open-base/core/expense/expense/infrastructure/adapters/expense-tax.adapter"
import { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"
import type { SubmissionEvidence } from "@open-base/core/approval/workflow/domain/values/submission-evidence.value"
import { ExpenseJournal } from "@open-base/core/expense/expense/domain/services/expense-journal.service"
import { ExpenseChangeValue } from "@open-base/core/expense/expense/domain/values/expense-change.value"
import { ExpenseEntity } from "@open-base/core/expense/expense/domain/entities/expense.entity"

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
    /** 費用を負担する案件と部門。 */
    project_id?: string | undefined
    organization_id?: string | undefined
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
  taxPeriodMonths?: string
  /** 下書きと訂正の版で取引先を指すとき、支払った日に仕入先として有効か。 */
  isSupplierActive: boolean
  /** 下書きと訂正の版で取引先を指すとき、取引先の名称と版が最新か。 */
  isSupplierCurrent: boolean
  /** 明細が指す案件が、全て記録されていて見られるか。案件を指す下書きと訂正の版で使う。 */
  areProjectsKnown: boolean
  /** 明細が指す部門が、どれも支払った日に有効か。部門を指す下書きと訂正の版で使う。 */
  areOrganizationsActive: boolean
  /** 承認、取消、払い戻しの版で作る仕訳の下書きの識別子と勘定科目。仕訳の勘定科目を設定していなければ null。 */
  journal: {
    entryId: string
    accounts: { expense: string; payable: string; cash: string; tax?: string | undefined }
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
    const command = new ExpenseChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      spent_on: props.spent_on,
      payee: props.payee,
      purpose: props.purpose,
      account_code: props.account_code,
      lines: props.lines,
      evidence: props.evidence,
      corrects: props.corrects,
      note: props.note,
      status: props.status,
      change: props.change,
      reason: props.reason,
    })

    const loaded = await this.deps.expenseRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("expense_revision_conflict")
    }

    if (command.isDraft && command.hasProjects && !props.areProjectsKnown) {
      return new ConflictError("expense_project_unavailable")
    }

    if (command.isDraft && command.hasOrganizations && !props.areOrganizationsActive) {
      return new ConflictError("expense_organization_unavailable")
    }

    const drafted = command.isDraft
      ? await this.deps.expenseTaxAdapter.execute({
          expense: command,
          taxPeriodStart: props.taxPeriodStart,
          taxPeriodMonths: props.taxPeriodMonths,
        })
      : null

    if (drafted instanceof ApplicationError) {
      return drafted
    }

    const approving = props.change.type === "approved" || props.change.type === "voided"
    const author = props.change.type === "approved" ? loaded.latest?.preparedBy : props.accountId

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

    const references = {
      accountId: props.accountId,
      employeeId: props.employeeId,
      today: props.today,
      settles: props.settles,
      approval,
      drafting: drafted,
      corrected,
    }

    const expense = loaded.latest
      ? loaded.latest.change(command, references)
      : ExpenseEntity.open(command, references)

    if (expense instanceof ApplicationError) {
      return expense
    }

    const checksSupplier = expense.checksPayee && expense.version.payee.counterparty !== null

    if (checksSupplier && !props.isSupplierActive) {
      return new ConflictError("expense_supplier_inactive")
    }

    if (checksSupplier && !props.isSupplierCurrent) {
      return new ConflictError("expense_supplier_outdated")
    }

    const entry = props.journal ? this.journalOf(expense, props.journal) : null

    const account = expense.version.status === "approved" ? props.journal?.accounts.tax : undefined

    return this.deps.expenseRepository.save(
      expense,
      props.key,
      entry,
      account === undefined ? null : { account, deductions: expense.taxing.deductions },
    )
  }

  /** 承認の版は経費の計上、払い戻しの版は未払金の支払の下書きを起こす。取消は元が計上済みの場合に限り逆仕訳の下書きを作る。 */
  private journalOf(expense: ExpenseEntity, journal: NonNullable<Props["journal"]>) {
    if (expense.version.status === "approved") {
      return new ExpenseJournal().expense(expense, journal.accounts, journal.entryId)
    }

    if (expense.version.status === "voided") {
      return new ExpenseJournal().reversal(expense, journal.entryId)
    }

    if (expense.version.status === "reimbursed") {
      return new ExpenseJournal().reimbursement(expense, journal.accounts, journal.entryId)
    }

    return null
  }
}
