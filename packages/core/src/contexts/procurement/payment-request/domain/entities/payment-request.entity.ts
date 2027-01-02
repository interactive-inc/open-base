import { ConflictError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"
import type { PayeeAccount } from "@open-base/core/procurement/payment-request/domain/values/payee-account.value"
import type { PaymentRequestChangeValue } from "@open-base/core/procurement/payment-request/domain/values/payment-request-change.value"

type Props = Readonly<{
  version: PaymentRequestChangeValue
  /** 依頼した人のアカウント。最初の版を記録した人から変わらない。 */
  requestedBy: string
  /** 直前の版に無く、この版で足した証憑。保存のときに添付へ紐付ける。保存済みの版では空。 */
  addedEvidence: readonly PaymentRequestChangeValue["evidence"][number][]
}>

type Change = Readonly<{
  accountId: string
  /** ほかの人の依頼の承認と取り消しを記録し、取り下げてよいか。 */
  canHandleAll: boolean
  /** 会社の今日。 */
  today: string
  /** 直前の版を本文にした承認。承認と取り消しの版のほかでは null。 */
  approval: ApprovedSubmission | null
  /** 直前の版が指す口座の中身。承認と取り消しの版のほかでは空。 */
  accounts: readonly PayeeAccount[]
}>

/**
 * 一件の支払依頼。下書きは依頼した人だけが直せ、直すと承認を取り直す。承認の後は、相手、額、期日、口座、証憑を変えず、
 * 承認を受けて取り消すことだけができる。受け取った請求書のデータを後から消せなくするため、証憑は足すだけで外さない。読んだ
 * 版が古いことは、承認を確かめる前にユースケースが断る。
 */
export class PaymentRequestEntity {
  readonly version
  readonly requestedBy
  readonly addedEvidence

  constructor(props: Props) {
    this.version = props.version
    this.requestedBy = props.requestedBy
    this.addedEvidence = props.addedEvidence
    Object.freeze(this)
  }

  /** 最初の版。証憑は、承認に出すまでに足せばよい。 */
  static open(
    command: PaymentRequestChangeValue,
    context: Readonly<{ accountId: string; today: string }>,
  ) {
    return command.status === "draft"
      ? PaymentRequestEntity.draft(command, {
          requestedBy: context.accountId,
          previous: null,
          today: context.today,
        })
      : new ConflictError("invalid_payment_request_transition")
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** この版を本文にして承認を申請できるか。証憑のある下書きは払うことの、承認された版は取り消すことの承認に出せる。 */
  get isSubmittable() {
    return (
      this.version.status === "approved" ||
      (this.version.status === "draft" && this.version.evidence.length > 0)
    )
  }

  /**
   * 承認に回す本文。申請できる版でないか、指した口座の中身（`accounts`）が無ければ null。口座の版は後から変わらないので、
   * 承認した振込先が一つに決まる。通貨と額は、額の大きさで承認する人を変えられるように、項目としても渡す。
   */
  approvalPayload(accounts: readonly PayeeAccount[]) {
    const pointed = this.version.bank_account

    const account = accounts.find(
      (item) => item.id === pointed?.id && item.revision === pointed.revision,
    )

    if (!this.isSubmittable || (pointed && !account)) {
      return null
    }

    return {
      payment_request_action: this.version.status === "draft" ? "approve" : "void",
      payment_request_record_id: this.id,
      payment_request_record_revision: this.revision,
      payment_request_terms: JSON.stringify({
        ...this.version.terms,
        // 名義の読みは、あるときだけ載せる。読みを持たない版の本文を、読みを載せる前に出した申請と同じに保つ。
        bank_account: account
          ? { ...account, holder_name_kana: account.holder_name_kana ?? undefined }
          : null,
        evidence: this.version.evidence.map((item) => item.attachment_id),
      }),
      currency: this.version.currency,
      amount_minor: this.version.amount_minor,
    }
  }

  /** 次の版。承認、取り消し、取り下げは、依頼の内容を変えない。 */
  change(command: PaymentRequestChangeValue, context: Change) {
    if (
      this.version.status !== "draft" &&
      !(this.version.status === "approved" && command.status === "voided")
    ) {
      return new ConflictError("payment_request_final")
    }

    // 下書きをほかの人が直せると、額や口座を決めた人が自分で承認できてしまう。
    if (
      context.accountId !== this.requestedBy &&
      (command.status === "draft" || !context.canHandleAll)
    ) {
      return new ConflictError("payment_request_requester_only")
    }

    if (command.status === "draft") {
      return PaymentRequestEntity.draft(command, {
        requestedBy: this.requestedBy,
        previous: this.version,
        today: context.today,
      })
    }

    if (
      !sameJson(command.terms, this.version.terms) ||
      (this.version.status === "draft" && command.status === "voided")
    ) {
      return new ConflictError("invalid_payment_request_transition")
    }

    return (
      this.checkApproval(command, context) ??
      new PaymentRequestEntity({
        version: command,
        requestedBy: this.requestedBy,
        addedEvidence: [],
      })
    )
  }

  /** 承認と取り消しに、直前の版を本文にした承認があるか。無ければ断る理由を返す。 */
  private checkApproval(command: PaymentRequestChangeValue, context: Change) {
    if (command.status === "discarded") {
      return null
    }

    if (!this.isSubmittable) {
      return new ConflictError("payment_request_evidence_required")
    }

    const payload = this.approvalPayload(context.accounts)

    return payload && context.approval?.matches(command.application_number ?? undefined, payload)
      ? null
      : new ConflictError("payment_request_approval_invalid")
  }

  private static draft(
    command: PaymentRequestChangeValue,
    context: Readonly<{
      requestedBy: string
      previous: PaymentRequestChangeValue | null
      today: string
    }>,
  ) {
    if (context.previous && !command.keepsEvidenceOf(context.previous)) {
      return new ConflictError("payment_request_evidence_fixed")
    }

    if (command.hasEvidenceReceivedAfter(context.today)) {
      return new ConflictError("payment_request_evidence_received_in_future")
    }

    return new PaymentRequestEntity({
      version: command,
      requestedBy: context.requestedBy,
      addedEvidence: command.evidence.slice(context.previous?.evidence.length ?? 0),
    })
  }
}
