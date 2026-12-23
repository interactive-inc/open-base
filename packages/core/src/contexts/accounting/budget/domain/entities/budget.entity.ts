import { ConflictError } from "@open-base/core/lib/errors"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import type { BudgetChangeValue } from "@open-base/core/accounting/budget/domain/values/budget-change.value"

/** 確定の版に固定する組織の単位の版。入口がCompanyの公開操作で確定する日の状態を読む。 */
type OrganizationUnit = Readonly<{
  id: string
  period_id: string
  period_revision: number
  code: string
  name: string
  /** 組織の変更の版。読んだ時点のCompanyの組織の状態を指す。 */
  organization_revision: number
  as_of: string
}>

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: BudgetChangeValue
  /** 最後の下書きの版を記録した人のアカウント。確定の承認は、この人以外の判断を求める。 */
  draftedBy: string
  /** 最後に確定した版。補正の下書きを足しても、承認を受けて確定するまでこの版が有効な予算になる。 */
  confirmation: Readonly<{
    revision: number
    application_number: number
    organization_unit: OrganizationUnit | null
  }> | null
}>

/**
 * 予算の版。下書きは何度でも直せ、確定は直前の下書きの版を本文にした承認を、その下書きを記録した人以外が
 * 判断したときだけ足せる。確定の版は下書きの内容を変えない。補正は確定した予算に下書きを足し、承認を受けて
 * 確定するまで前の確定の版が有効なまま残る。取消は一度も確定していない下書きだけで、取り消した予算には版を
 * 足さない。年度と組織の単位は最初の版から変えず、同じ組織の単位で年度が重なる予算は一つだけ。
 */
export class BudgetEntity {
  readonly version
  readonly draftedBy
  readonly confirmation

  constructor(props: Props) {
    this.version = props.version
    this.draftedBy = props.draftedBy
    this.confirmation = props.confirmation

    if (!this.isConsistent) {
      throw new Error("inconsistent budget")
    }

    Object.freeze(this)
  }

  /** 最初の下書き。同じ組織の単位で年度が重なる、取り消していない予算があれば立てられない。 */
  static open(
    command: BudgetChangeValue,
    context: Readonly<{ accountId: string; others: readonly BudgetEntity[] }>,
  ) {
    if (command.expected_revision !== 0) {
      return new ConflictError("budget_revision_conflict")
    }

    if (command.change.type !== "drafted") {
      return new ConflictError("invalid_budget_transition")
    }

    if (context.others.some((other) => other.occupies(command))) {
      return new ConflictError("budget_period_taken")
    }

    if (command.total > BigInt(Number.MAX_SAFE_INTEGER)) {
      return new ConflictError("budget_amount_out_of_range")
    }

    return new BudgetEntity({ version: command, draftedBy: context.accountId, confirmation: null })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  get status() {
    return this.version.change.type === "drafted" ? "draft" : this.version.change.type
  }

  get totalYen() {
    return Number(this.version.total)
  }

  /** この版が、確定の版そのものか。補正の下書きは前の確定を持つが、確定の版ではない。 */
  get isConfirmed() {
    return this.confirmation?.revision === this.revision
  }

  /**
   * 消せる予算か。一度も確定していない予算（下書きと取り消した下書き）だけを消せる。確定した予算は、補正の下書きが
   * 最新の版でも、確定の版を残すために消さない。
   */
  get isDeletable() {
    return this.confirmation === null
  }

  /**
   * 下書きの版を承認に回す本文。下書きでなければ無い。版は追記だけで変えないため、予算の識別子と下書きの版で承認する
   * 内容が一つに決まる。`budget_terms` は判断の画面に出す要約で、明細は件数と合計だけを載せる。
   */
  get approvalPayload() {
    if (this.status !== "draft") {
      return null
    }

    const year = this.version.fiscal_year
    const scope = this.version.scope

    return {
      budget_action: "confirm",
      budget_record_id: this.id,
      budget_record_revision: this.revision,
      budget_terms: JSON.stringify({
        title: this.version.title,
        fiscal_year: `${year.starts_month}..${year.ends_month}`,
        scope: scope.kind === "company" ? "company" : `organization:${scope.organization_id}`,
        lines: this.version.lines.length,
        total_yen: this.totalYen,
      }),
    }
  }

  /** 次の版。確定の版では、直前の下書きの版に結び付いた承認を確かめ、組織の単位の版を固定する。 */
  change(
    command: BudgetChangeValue,
    context: Readonly<{
      accountId: string
      /** 確定の版で、直前の下書きの版を本文にした承認。 */
      approval: ApprovedSubmission | null
      /** 組織の単位の今日の版。`BudgetChangeValue.requiresOrganizationUnit` が真の版で使う。 */
      organizationUnit: OrganizationUnit | null
    }>,
  ) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("budget_revision_conflict")
    }

    if (this.status === "cancelled") {
      return new ConflictError("budget_cancelled")
    }

    if (
      command.id !== this.id ||
      !command.hasSameScope(this.version) ||
      !command.fiscal_year.equals(this.version.fiscal_year)
    ) {
      return new ConflictError("invalid_budget_transition")
    }

    if (command.reason === undefined && this.requiresReason(command)) {
      return new ConflictError("budget_reason_required")
    }

    if (command.change.type !== "drafted" && !this.canSettle(command)) {
      return new ConflictError("invalid_budget_transition")
    }

    if (command.total > BigInt(Number.MAX_SAFE_INTEGER)) {
      return new ConflictError("budget_amount_out_of_range")
    }

    if (command.change.type !== "confirmed") {
      return new BudgetEntity({
        version: command,
        draftedBy: command.change.type === "drafted" ? context.accountId : this.draftedBy,
        confirmation: this.confirmation,
      })
    }

    const payload = this.approvalPayload

    if (!payload || !context.approval?.matches(command.change.application_number, payload)) {
      return new ConflictError("budget_approval_invalid")
    }

    const unit = command.scope.kind === "organization" ? context.organizationUnit : null

    if (command.scope.kind === "organization" && unit?.id !== command.scope.organization_id) {
      return new ConflictError("budget_organization_unavailable")
    }

    return new BudgetEntity({
      version: command,
      draftedBy: this.draftedBy,
      confirmation: {
        revision: command.revision,
        application_number: command.change.application_number,
        organization_unit: unit,
      },
    })
  }

  /** 送られた最初の版と、同じ組織の単位で年度が重なるか。取り消した予算は年度を占めない。 */
  private occupies(command: BudgetChangeValue) {
    return (
      this.id !== command.id &&
      this.status !== "cancelled" &&
      this.version.hasSameScope(command) &&
      this.version.fiscal_year.overlaps(command.fiscal_year)
    )
  }

  /**
   * 版に理由が要るか。確定の版と、確定した予算に足す補正の下書きは、承認を受けた予算を変える版なので理由を省けない。
   * 一度も確定していない予算の下書きと取消は、危険度の低い下書きとして理由を省ける。
   */
  private requiresReason(command: BudgetChangeValue) {
    return command.change.type === "confirmed" || this.confirmation !== null
  }

  /** 下書きの内容を変えずに確定か取消にする版か。取消は一度も確定していない予算だけ。 */
  private canSettle(command: BudgetChangeValue) {
    return (
      this.status === "draft" &&
      this.version.hasSameContent(command) &&
      (command.change.type === "confirmed" || this.confirmation === null)
    )
  }

  /** 確定の版が自分の承認を指し、組織の単位の予算だけが組織の単位の版を持つか。 */
  private get isConsistent() {
    if (
      this.version.change.type === "confirmed" &&
      (!this.isConfirmed ||
        this.confirmation?.application_number !== this.version.change.application_number)
    ) {
      return false
    }

    return (
      this.confirmation === null ||
      (this.confirmation.organization_unit !== null) ===
        (this.version.scope.kind === "organization")
    )
  }
}
