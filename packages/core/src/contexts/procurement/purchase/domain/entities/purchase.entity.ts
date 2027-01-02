import { ConflictError } from "@open-base/core/lib/errors"
import type { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"
import type { PurchaseChangeValue } from "@open-base/core/procurement/purchase/domain/values/purchase-change.value"
import { PurchaseRuleValue } from "@open-base/core/procurement/purchase/domain/values/purchase-rule.value"
import { PurchaseTransitionService } from "@open-base/core/procurement/purchase/domain/services/purchase-transition.service"

const purchaseTransitionService = new PurchaseTransitionService()

type Props = Readonly<{
  version: PurchaseChangeValue
  /** 今の依頼を出した人。改めた依頼では改めた人に移る。 */
  requestedBy: string
  /**
   * 発注の承認。`request_revision` は承認した依頼の版で、`total_minor` は変更で超えられない総額。`application_number` は、
   * 契約で決めた額の中の依頼を、承認を省いて発注したなら null。
   */
  approval: Readonly<{
    application_number: number | null
    request_revision: number
    total_minor: number
  }> | null
  rule: PurchaseRuleValue | null
  /** 取引先へ示した発注の内容のハッシュ。 */
  noticeDigest: string | null
  /** 変更前の発注額。減額と同額の変更は契約の残額を使わない。 */
  previousTotal?: number
  /** 導入の前に済んだ発注の記録か。承認はこの仕組みの外で済んでいるので、契約の残額を確かめない。 */
  isPriorOrder?: boolean
}>

/** 版を足す人と、その版で確かめた承認と発注の内容のハッシュ。 */
type Entry = Readonly<{
  accountId: string
  approval: ApprovedSubmission | null
  /** 承認を省くと導入先が決めていて、総額が、指す仕入先との契約で決めた額の中か。 */
  isApprovalWaivedUnderContract: boolean
  noticeDigest: string | null
}>

/**
 * 購買の版。依頼した版は承認に回し、承認を受けたか、承認を省ける依頼の版だけを発注にできる。
 * 発注した後の受領、検査、協議、支払の記録、変更、訂正を新しい版として足す。
 */
export class PurchaseEntity {
  readonly version
  readonly requestedBy
  readonly approval
  readonly rule
  readonly noticeDigest
  readonly needsContractLimit

  constructor(props: Props) {
    this.version = props.version
    this.requestedBy = props.requestedBy
    this.approval = props.approval
    this.rule = props.rule
    this.noticeDigest = props.noticeDigest

    this.needsContractLimit =
      props.isPriorOrder !== true &&
      props.approval?.application_number === null &&
      (props.version.change.type === "ordered" ||
        (props.version.change.type === "amended" &&
          (props.previousTotal === undefined || props.version.total_minor > props.previousTotal)))

    Object.freeze(this)
  }

  /** 最初の版。依頼だけを受け付ける。 */
  static open(command: PurchaseChangeValue, entry: Entry) {
    if (command.expected_revision !== 0) {
      return new ConflictError("purchase_revision_conflict")
    }

    if (command.change.type !== "requested") {
      return new ConflictError("invalid_purchase_transition")
    }

    return PurchaseEntity.record(command, {
      requestedBy: entry.accountId,
      approval: null,
      noticeDigest: entry.noticeDigest,
    })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 受領した日から数えた支払期日の上限。受領の前と、上限の無い購買では null。 */
  get paymentLimitOn() {
    return this.rule?.paymentLimitOn(this.version) ?? null
  }

  /** 支払いを待っている期日。支払いを記録した購買、発注の前、取り消した購買では null。 */
  get paymentDeadlineOn() {
    if (
      (this.version.payment !== null &&
        (!this.version.payment.parts ||
          this.version.payment.amount_minor === this.version.total_minor)) ||
      this.version.status === "requested" ||
      this.version.status === "cancelled"
    ) {
      return null
    }

    return this.version.notice?.payment_due_on ?? this.paymentLimitOn
  }

  /** 利用中の取引先と契約を要する版か。新しく依頼するか発注する版だけが当たる。 */
  get checksReferences() {
    return (
      this.version.change.type === "requested" ||
      this.version.change.type === "revised" ||
      this.version.change.type === "ordered"
    )
  }

  /** 次の版。 */
  change(command: PurchaseChangeValue, entry: Entry) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("purchase_revision_conflict")
    }

    if (this.version.status === "cancelled") {
      return new ConflictError("purchase_cancelled")
    }

    if (
      command.id !== this.id ||
      command.counterparty_id !== this.version.counterparty_id ||
      !purchaseTransitionService.allowsTransition(
        this.version,
        command,
        this.approval?.total_minor ?? null,
      )
    ) {
      return new ConflictError("invalid_purchase_transition")
    }

    const approval =
      command.change.type === "ordered"
        ? this.approve(command.change.application_number, entry)
        : this.approval

    if (approval instanceof ConflictError) {
      return approval
    }

    return PurchaseEntity.record(command, {
      requestedBy: command.change.type === "revised" ? entry.accountId : this.requestedBy,
      approval,
      noticeDigest: entry.noticeDigest,
      previousTotal: this.version.total_minor,
    })
  }

  /** この依頼の版を本文にした承認か、申請番号が無ければ承認を省ける依頼かを確かめ、依頼の総額を残す。 */
  private approve(applicationNumber: number | null, entry: Entry) {
    const payload = this.version.approvalPayload

    if (!payload) {
      return new ConflictError("purchase_approval_invalid")
    }

    if (
      applicationNumber === null &&
      !(entry.isApprovalWaivedUnderContract && this.version.contract)
    ) {
      return new ConflictError("purchase_approval_required")
    }

    if (applicationNumber !== null && !entry.approval?.matches(applicationNumber, payload)) {
      return new ConflictError("purchase_approval_invalid")
    }

    return {
      application_number: applicationNumber,
      request_revision: payload.purchase_revision,
      total_minor: payload.total_minor,
    }
  }

  /** 発注日の規則に当てて、記録する版を作る。取り消す版には規則の検査を当てない。 */
  private static record(command: PurchaseChangeValue, props: Omit<Props, "version" | "rule">) {
    const rule = PurchaseRuleValue.determine(command)

    if (command.status !== "cancelled" && command.notice !== null) {
      const failure = rule ? rule.check(command) : new ConflictError("purchase_rule_unavailable")

      if (failure) {
        return failure
      }
    }

    if ((command.notice === null) !== (props.noticeDigest === null)) {
      return new ConflictError("invalid_purchase_transition")
    }

    return new PurchaseEntity({
      version: command,
      requestedBy: props.requestedBy,
      approval: props.approval,
      rule,
      noticeDigest: props.noticeDigest,
      ...(props.previousTotal === undefined ? {} : { previousTotal: props.previousTotal }),
    })
  }
}
