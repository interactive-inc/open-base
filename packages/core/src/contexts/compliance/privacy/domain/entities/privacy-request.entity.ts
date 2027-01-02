import { ConflictError, ForbiddenError, type ApplicationError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { PrivacyRequestValue } from "@open-base/core/compliance/privacy/domain/values/privacy-request.value"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"

type PrivacyRequestDecisionContext = Readonly<{
  /** 請求者と、代理人がいれば代理人の、最後の本人確認が確認済みか。 */
  verified: boolean
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  decidedByHuman: boolean
  /** 応じない部分を含めて終えるときに、合成側が確かめたSystemの承認。 */
  approval: ApprovedSubmission | null
}>

type PrivacyRequestAgent = {
  kind: "legal_representative" | "delegated_agent"
  name: string
  authority_evidence:
    | "other"
    | "family_register"
    | "guardianship_registration"
    | "power_of_attorney"
} | null
type PrivacyRequestScope = {
  description: string
  categories: (
    | "other"
    | "contact"
    | "identity"
    | "employment"
    | "inquiry"
    | "transaction"
    | "provision_record"
    | "health"
  )[]
}
type PrivacyRequestProposal = {
  status: "partially_responded" | "refused"
  non_compliance_reason: string
} | null
type PrivacyRequestResponse = {
  summary: string
  non_compliance_reason: string | null
  application_number: number | null
} | null

/** 記録する対応の形。 */
type ActionShape =
  | Readonly<{ kind: "correction" | "erasure" }>
  | Readonly<{ kind: "suspension"; scope: "use" | "third_party_provision" }>
  | Readonly<{
      kind: "disclosure"
      sources: ReadonlyArray<"inquiry" | "provision" | "shareholder">
    }>

/** 請求者と代理人の、最後の本人確認の結果。記録が無ければ null。 */
type LatestVerification = Readonly<{
  requester: "verified" | "failed" | null
  agent: "verified" | "failed" | null
}>

/**
 * 承認の申請の本文。応じない部分を含めて請求を終える案を判断する。版は追記だけで変えないため、請求の識別子と案を
 * 書いた版で判断する内容が一つに決まる。`privacy_terms` は判断の画面に出す要約で、請求者の名前と連絡先は載せない。
 */
type ApprovalPayload = Readonly<{
  privacy_action: "refuse" | "partially_respond"
  privacy_record_id: string
  privacy_record_revision: number
  privacy_terms: string
}>

type Props = Readonly<{
  id: string
  baseRevision: number
  kind:
    | "disclosure"
    | "correction"
    | "suspension"
    | "erasure"
    | "third_party_stop"
    | "provision_record_disclosure"
  requester:
    | { type: "person"; person_id: string }
    | { type: "employee"; employee_id: string }
    | { type: "unknown"; name: string; contact: string | null }
  agent: PrivacyRequestAgent
  scope: PrivacyRequestScope
  receivedAt: string
  dueOn: string | null
  status:
    | "received"
    | "verifying"
    | "in_progress"
    | "responded"
    | "partially_responded"
    | "refused"
    | "withdrawn"
  proposal: PrivacyRequestProposal
  response: PrivacyRequestResponse
  reason: string
}>

/**
 * 個人情報の請求の版。最初の版は受付（received）で、種類、請求者、代理人、受け付けた日時は変えない。状態は
 * `NEXT` の範囲で進める。対応済み、一部の対応、拒否は人が本人のセッションで記録し、対応済みと
 * 一部の対応は本人確認を済ませてから記録する。一部の対応と拒否は、前の版に書いた案と同じ終わり方と理由で、その版の
 * Systemの承認を付けて記録する。
 */
export class PrivacyRequestEntity {
  /**
   * 状態から進める先。本人確認の結果によらず拒否と取り下げはできる。対応済みと一部の対応は対応中からだけ進める。終えた
   * 状態からは進まない。
   */
  private static readonly NEXT: Readonly<Record<Props["status"], ReadonlyArray<Props["status"]>>> =
    {
      received: ["verifying", "in_progress", "refused", "withdrawn"],
      verifying: ["in_progress", "refused", "withdrawn"],
      in_progress: ["responded", "partially_responded", "refused", "withdrawn"],
      responded: [],
      partially_responded: [],
      refused: [],
      withdrawn: [],
    }

  /** 請求に応じて本人に答える状態。本人確認を済ませてからでないと進めない。 */
  private static readonly RESPONDING: ReadonlyArray<Props["status"]> = [
    "responded",
    "partially_responded",
  ]

  readonly id
  readonly baseRevision
  readonly kind
  readonly requester
  readonly agent
  readonly scope
  readonly receivedAt
  readonly dueOn
  readonly status
  readonly proposal
  readonly response
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.kind = props.kind
    this.requester = props.requester
    this.agent = props.agent
    this.scope = props.scope
    this.receivedAt = props.receivedAt
    this.dueOn = props.dueOn
    this.status = props.status
    this.proposal = props.proposal
    this.response = props.response
    this.reason = props.reason
    Object.freeze(this)
  }

  /** この版の番号。 */
  get revision() {
    return this.baseRevision + 1
  }

  /** 終えた請求か。終えた請求には版を足さない。 */
  get isClosed() {
    return PrivacyRequestEntity.NEXT[this.status].length === 0
  }

  /** 本人が答えを受け取る終わり方か。取り下げは含まない。 */
  private get isDecision() {
    return this.status !== "withdrawn" && this.isClosed
  }

  /** この版に書いた案の承認の本文。案が無ければ null。 */
  get approvalPayload(): ApprovalPayload | null {
    if (this.proposal === null) {
      return null
    }

    return {
      privacy_action: this.proposal.status === "refused" ? "refuse" : "partially_respond",
      privacy_record_id: this.id,
      privacy_record_revision: this.revision,
      privacy_terms: JSON.stringify({
        kind: this.kind,
        status: this.proposal.status,
        non_compliance_reason: this.proposal.non_compliance_reason,
      }),
    }
  }

  /** 最初の版を作る。 */
  static open(
    command: PrivacyRequestValue,
    context: Readonly<{ now: Date }>,
  ): PrivacyRequestEntity | ApplicationError {
    if (command.expected_revision !== 0) {
      return new ConflictError("privacy_revision_conflict")
    }

    const next = PrivacyRequestEntity.from(command)
    const shape = next.checkShape(command.isNonCompliance)

    if (shape) {
      return shape
    }

    if (next.status !== "received") {
      return new ConflictError("privacy_status_invalid")
    }

    if (Date.parse(next.receivedAt) > context.now.getTime()) {
      return new ConflictError("privacy_received_in_future")
    }

    return next
  }

  /** この版に続く版を作る。 */
  change(
    command: PrivacyRequestValue,
    context: PrivacyRequestDecisionContext,
  ): PrivacyRequestEntity | ApplicationError {
    if (this.revision !== command.expected_revision) {
      return new ConflictError("privacy_revision_conflict")
    }

    const next = PrivacyRequestEntity.from(command)
    const shape = next.checkShape(command.isNonCompliance)

    if (shape) {
      return shape
    }

    if (
      this.id !== next.id ||
      this.kind !== next.kind ||
      this.receivedAt !== next.receivedAt ||
      JSON.stringify(this.requester) !== JSON.stringify(next.requester) ||
      JSON.stringify(this.agent) !== JSON.stringify(next.agent)
    ) {
      return new ConflictError("privacy_content_fixed")
    }

    if (!this.canMoveTo(next.status)) {
      return new ConflictError("privacy_transition_invalid")
    }

    if (next.isDecision && !context.decidedByHuman) {
      return new ForbiddenError("privacy_human_decision_required")
    }

    if (PrivacyRequestEntity.RESPONDING.includes(next.status) && !context.verified) {
      return new ConflictError("privacy_identity_unverified")
    }

    if (command.isNonCompliance) {
      if (
        this.proposal === null ||
        this.proposal.status !== next.status ||
        this.proposal.non_compliance_reason !== next.response?.non_compliance_reason
      ) {
        return new ConflictError("privacy_proposal_mismatch")
      }

      const payload = this.approvalPayload

      if (
        !payload ||
        !context.approval?.matches(next.response?.application_number ?? undefined, payload)
      ) {
        return new ConflictError("privacy_approval_invalid")
      }
    }

    return next
  }

  /** 送られた内容のとおりの版。保存した版を読み戻すときにも使う。 */
  static from(command: PrivacyRequestValue) {
    return new PrivacyRequestEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      kind: command.kind,
      requester: command.requester,
      agent: command.agent,
      scope: command.scope,
      receivedAt: command.received_at,
      dueOn: command.due_on,
      status: command.status,
      proposal: command.proposal,
      response: command.response,
      reason: command.reason,
    })
  }

  /** 同じ冪等キーで送られた内容が、この版と同じか。 */
  isSameAs(command: PrivacyRequestValue) {
    return sameJson(this, PrivacyRequestEntity.from(command))
  }

  /** 次の状態へ進めるか。終えていなければ同じ状態のまま範囲や期限を変える版も足せる。 */
  canMoveTo(status: Props["status"]) {
    if (this.status === status) {
      return !this.isClosed
    }

    return PrivacyRequestEntity.NEXT[this.status].includes(status)
  }

  /**
   * 本人確認を済ませたか。請求者の最後の確認が確認済みで、代理人がいれば代理人の最後の確認も確認済みのときに限る。
   * 確認に失敗した後に確認し直せば、最後の結果を使う。
   */
  isVerifiedBy(verification: LatestVerification) {
    return (
      verification.requester === "verified" &&
      (this.agent === null || verification.agent === "verified")
    )
  }

  /**
   * 請求に応じた対応を記録できるか。終えた請求には記録せず、本人確認を済ませるまでは書き出しも引き渡しも記録もしない。
   */
  checkAction(action: ActionShape, isVerified: boolean): ApplicationError | null {
    if (this.isClosed) {
      return new ConflictError("privacy_request_closed")
    }

    if (!isVerified) {
      return new ConflictError("privacy_identity_unverified")
    }

    if (!this.accepts(action)) {
      return new ConflictError("privacy_action_kind_mismatch")
    }

    return null
  }

  /**
   * 請求の種類ごとに記録できる対応。利用の停止と消去の請求（法35条1項）には、利用の停止と消去のどちらでも応じられる。
   * 第三者への提供の停止（35条3項）には提供を止めた範囲で応じる。第三者提供の記録の開示（33条5項）は、この業務の記録
   * だけを書き出す。
   */
  private accepts(action: ActionShape) {
    switch (action.kind) {
      case "correction":
        return this.kind === "correction"
      case "erasure":
        return this.kind === "erasure" || this.kind === "suspension"
      case "suspension":
        return action.scope === "use"
          ? this.kind === "suspension" || this.kind === "erasure"
          : this.kind === "third_party_stop"
      case "disclosure":
        return (
          this.kind === "disclosure" ||
          (this.kind === "provision_record_disclosure" &&
            action.sources.every((source) => source === "provision"))
        )
    }
  }

  /** 版の形の規則。状態と、案と応答の組み合わせ。 */
  private checkShape(isNonCompliance: boolean): ApplicationError | null {
    if (this.proposal !== null && this.isClosed) {
      return new ConflictError("privacy_proposal_invalid")
    }

    if (!this.isDecision) {
      return this.response === null ? null : new ConflictError("privacy_response_invalid")
    }

    if (this.response === null) {
      return new ConflictError("privacy_response_invalid")
    }

    if (isNonCompliance) {
      return this.response.non_compliance_reason !== null &&
        this.response.application_number !== null
        ? null
        : new ConflictError("privacy_response_invalid")
    }

    return this.response.non_compliance_reason === null && this.response.application_number === null
      ? null
      : new ConflictError("privacy_response_invalid")
  }
}
