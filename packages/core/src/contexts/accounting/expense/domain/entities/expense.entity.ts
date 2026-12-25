import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import type { ExpenseChangeValue } from "@open-base/core/accounting/expense/domain/values/expense-change.value"
import { ExpenseTaxingValue } from "@open-base/core/accounting/expense/domain/values/expense-taxing.value"
import { ReconcileExpenseTaxService } from "@open-base/core/accounting/expense/domain/services/reconcile-expense-tax.service"

/** 版を足すときに、経費の外から読んで確かめるもの。 */
type References = Readonly<{
  accountId: string
  employeeId: string
  /** 会社の営業日。新しく足した証憑の入力の日にする。 */
  today: string
  /** 承認した経費の取消と払い戻しの記録、他人の経費の承認の記録と取り下げをする権限を持つか。 */
  settles: boolean
  /** 承認と取消の版で、直前の版を本文にした申請の承認。 */
  approval: ApprovedSubmission | null
  /** 下書きと訂正の版で、消費税の公開操作で求めた登録、税額、控除の割合。 */
  drafting: unknown
  /** 取り消した経費を直して申請し直すときの、元の経費の最新の版。 */
  corrected: ExpenseEntity | null
}>

type Approval = Readonly<{ application_number: number; expense_revision: number }>

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: ExpenseChangeValue
  /** 立て替えた従業員。最初の版を記録した在籍する従業員で、変えない。 */
  claimant: Readonly<{ account_id: string; employee_id: string }>
  /** 証憑ごとの入力の記録。版に足した日と、受け取った日からの日数。 */
  inputs: readonly Readonly<{ attached_on: string; input_days: number }>[]
  taxing: ExpenseTaxingValue
  /** 最後の下書きの版を記録した人のアカウント。 */
  preparedBy: string
  approval: Approval | null
  voiding: Approval | null
  /** この版で新しく結ぶ証憑。保存した版を読んだときは結び終えているので空。 */
  addedEvidence: ExpenseChangeValue["evidence"]
  /** 新しく結ぶ証憑のうち、取り消した元の経費に結んであったもの。 */
  reusedAttachmentIds: ReadonlySet<string>
}>

/**
 * 経費の版。立て替えた従業員だけが下書きを足して訂正し、本人以外の承認を受けた下書きの版だけを承認の版に
 * する。承認した版の内容は変えず、払い戻した事実の記録か、承認を受けた取消と申請し直しで直す。証憑は
 * 外さずに後ろへ足し、足した日を入力の日として残す。
 */
export class ExpenseEntity {
  readonly version
  readonly claimant
  readonly inputs
  readonly taxing
  readonly preparedBy
  readonly approval
  readonly voiding
  readonly addedEvidence
  readonly reusedAttachmentIds

  constructor(props: Props) {
    this.version = props.version
    this.claimant = props.claimant
    this.inputs = props.inputs
    this.taxing = props.taxing
    this.preparedBy = props.preparedBy
    this.approval = props.approval
    this.voiding = props.voiding
    this.addedEvidence = props.addedEvidence
    this.reusedAttachmentIds = props.reusedAttachmentIds
    Object.freeze(this)
  }

  /** 最初の下書き。記録した人を立て替えた従業員にする。 */
  static open(command: ExpenseChangeValue, context: References) {
    if (command.expected_revision !== 0) {
      return new ConflictError("expense_revision_conflict")
    }

    if (command.change.type !== "drafted") {
      return new ConflictError("invalid_expense_transition")
    }

    const inputs = ExpenseEntity.inputsOf(command.evidence, context.today)

    if (inputs instanceof ApplicationError) {
      return inputs
    }

    const taxing = ExpenseEntity.reconcile(command, context.drafting)

    if (taxing instanceof ApplicationError) {
      return taxing
    }

    const corrected = command.corrects ? context.corrected : null

    if (
      command.corrects &&
      (corrected?.version.status !== "voided" ||
        corrected.claimant.account_id !== context.accountId)
    ) {
      return new ConflictError("expense_correction_invalid")
    }

    const linked = new Set(corrected?.version.evidence.map((item) => item.attachment_id))

    return new ExpenseEntity({
      version: command,
      claimant: { account_id: context.accountId, employee_id: context.employeeId },
      inputs,
      taxing,
      preparedBy: context.accountId,
      approval: null,
      voiding: null,
      addedEvidence: command.evidence,
      reusedAttachmentIds: new Set(
        command.evidence.map((item) => item.attachment_id).filter((id) => linked.has(id)),
      ),
    })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.expected_revision + 1
  }

  /** 支払先の取引先が有効で最新かを保存の前に確かめる版か。 */
  get checksPayee() {
    return this.version.isDraft
  }

  /**
   * 承認の申請の本文。経費の承認と、承認した経費の取消を同じ手続きで判断し、`expense_action` で区別する。
   * 他の版は申請に回せないので null。版は追記だけで変えないため、経費の識別子と版で承認する内容が一つに
   * 決まる。`expense_terms` は判断の画面に出す要約で、証憑は添付の識別子だけを載せ、判断する人が
   * `ReadExpenseEvidence` で開く。
   */
  get approvalPayload() {
    if (this.version.status !== "draft" && this.version.status !== "approved") {
      return null
    }

    return {
      expense_action: this.version.status === "draft" ? "approve" : "void",
      expense_record_id: this.id,
      expense_record_revision: this.revision,
      expense_terms: JSON.stringify({
        claimant: this.claimant.employee_id,
        spent_on: this.version.spent_on,
        payee: this.version.payee.name,
        supplier: this.taxing.supplier.status,
        purpose: this.version.purpose,
        total_minor: this.version.totalMinor,
        tax_minor: this.taxing.tax.tax_minor,
        evidence: this.version.evidence.map((item) => item.attachment_id),
        corrects: this.version.corrects?.expense_id ?? null,
      }),
    }
  }

  /** 次の版。承認の後の版は、下書きの版で求めた税額と控除の割合を引き継ぐ。 */
  change(command: ExpenseChangeValue, context: References) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("expense_revision_conflict")
    }

    if (!this.isOpenTo(command)) {
      return new ConflictError("expense_final")
    }

    if (command.id !== this.id || !this.allows(command)) {
      return new ConflictError("invalid_expense_transition")
    }

    const denied = this.deny(command, context)

    if (denied) {
      return denied
    }

    const added = command.evidence.slice(this.version.evidence.length)
    const inputs = ExpenseEntity.inputsOf(added, context.today)

    if (inputs instanceof ApplicationError) {
      return inputs
    }

    const taxing = command.isDraft
      ? ExpenseEntity.reconcile(command, context.drafting)
      : this.taxing

    if (taxing instanceof ApplicationError) {
      return taxing
    }

    const approval = this.approve(command, context.approval)

    if (approval instanceof ApplicationError) {
      return approval
    }

    return new ExpenseEntity({
      version: command,
      claimant: this.claimant,
      inputs: [...this.inputs, ...inputs],
      taxing,
      preparedBy: command.isDraft ? context.accountId : this.preparedBy,
      approval: command.change.type === "approved" ? approval : this.approval,
      voiding: command.change.type === "voided" ? approval : null,
      addedEvidence: added,
      reusedAttachmentIds: new Set(),
    })
  }

  /** 承認した経費には払い戻しの記録か取消だけを、下書きには全ての版を足せる。ほかの状態には足せない。 */
  private isOpenTo(command: ExpenseChangeValue) {
    return (
      this.version.status === "draft" ||
      (this.version.status === "approved" &&
        (command.change.type === "reimbursed" || command.change.type === "voided"))
    )
  }

  private allows(command: ExpenseChangeValue) {
    switch (command.change.type) {
      case "drafted":
        return false
      case "revised":
        return command.revises(this.version)
      case "approved":
      case "discarded":
        return this.version.status === "draft" && command.hasSameContent(this.version)
      case "reimbursed":
      case "voided":
        return this.version.status === "approved" && command.hasSameContent(this.version)
    }
  }

  /**
   * 下書きと訂正は立て替えた本人だけ。承認の記録と取り下げは本人か精算の権限を持つ人、払い戻しの記録と
   * 取消は精算の権限を持つ本人以外の人。
   */
  private deny(command: ExpenseChangeValue, context: References) {
    const own = this.claimant.account_id === context.accountId

    switch (command.change.type) {
      case "drafted":
      case "revised":
        return own ? null : new ConflictError("expense_claimant_only")
      case "approved":
      case "discarded":
        return own || context.settles ? null : new ConflictError("expense_settlement_forbidden")
      case "reimbursed":
        if (!context.settles) {
          return new ConflictError("expense_settlement_forbidden")
        }

        return own ? new ConflictError("expense_self_settlement") : null
      case "voided":
        return context.settles ? null : new ConflictError("expense_settlement_forbidden")
    }
  }

  /** 新しく足した証憑の入力の記録。受け取った日より前に足したことになる証憑は断る。 */
  private static inputsOf(added: ExpenseChangeValue["evidence"], today: string) {
    const inputs = added.map((item) => ({
      attached_on: today,
      input_days: Math.round(
        (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${item.received_on}T00:00:00Z`)) / 86400000,
      ),
    }))

    return inputs.some((item) => item.input_days < 0)
      ? new ConflictError("expense_evidence_received_after_input")
      : inputs
  }

  /** 求めた税額と控除の割合を確かめ、経費の記載と一致するときだけ版に固定する。 */
  private static reconcile(command: ExpenseChangeValue, drafting: unknown) {
    const taxing = ExpenseTaxingValue.from(drafting)

    if (taxing instanceof ApplicationError) {
      return taxing
    }

    return new ReconcileExpenseTaxService().reconcileExpenseTax(command, taxing) ?? taxing
  }

  /** 承認と取消の版では、直前の版を本文にした承認を確かめる。 */
  private approve(command: ExpenseChangeValue, approval: ApprovedSubmission | null) {
    if (command.change.type !== "approved" && command.change.type !== "voided") {
      return null
    }

    const payload = this.approvalPayload

    if (!payload || !approval?.matches(command.change.application_number, payload)) {
      return new ConflictError("expense_approval_invalid")
    }

    return {
      application_number: command.change.application_number,
      expense_revision: this.revision,
    }
  }
}
