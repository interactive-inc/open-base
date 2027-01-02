import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import type { PrivacyActionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-action.repository"
import { PrivacyActionValue } from "@open-base/core/compliance/privacy/domain/values/privacy-action.value"
import type { PrivacyRequestEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-request.entity"
import type { PrivacyRecordOwners } from "@open-base/core/compliance/privacy/infrastructure/adapters/privacy-record-owners"
import type { PrivacyShareholderLinkAdapter } from "@open-base/core/compliance/privacy/infrastructure/adapters/privacy-shareholder-link.adapter"
import { sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PrivacyActionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-action.entity"

type PrivacyErasure = Extract<PrivacyActionEntity["action"], { kind: "erasure" }>

type Deps = Readonly<{
  requestsRepository: PrivacyRequestRepository
  actionsRepository: PrivacyActionRepository
  shareholderLinkAdapter: PrivacyShareholderLinkAdapter
  recordOwners: PrivacyRecordOwners
}>

type Props = Readonly<{
  id: string
  request_id: string
  target:
    | { type: "employee"; employee_id: string; template_code: string }
    | {
        type: "inquiry"
        inquiry_id: string
        basis: "retention_expired" | "individual_number" | "requester_request"
      }
    | {
        type: "health"
        employee_id: string
        preservation: "clear" | "held"
        preservation_reference: string
        application_number: number | null
      }
    | { type: "shareholder"; shareholder_id: string }
    | { type: "other"; owner: string; description: string }
  blocked: { reason_kind: "other" | "legal_hold" | "statutory_retention"; detail: string } | null
  prepare_approval?: true | undefined
  key: string
}>

/**
 * 消去の請求に応じて、消去を所有する業務の手続きに引き渡し、結果を対応の記録に残す。この業務は記録を直接消さない。
 * 保全や法定の保存の義務で消せないと分かっているときは、引き渡さず理由だけを残す。所有者を文字で持つ記録は引き渡し先が
 * 無いため、消せない理由だけを残せる。従業員の消去は請求者の従業員に、株主名簿の記載は請求者が社外の人物の請求に限り、
 * その人物に今結び付いていることを確かめる。同じ冪等キーの再送は記録済みの結果を返す。
 */
export class HandOffPrivacyErasure {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.actionsRepository.load(props.id, props.key)

    if (loaded.replay) {
      const action = loaded.replay.action

      return !props.prepare_approval &&
        loaded.replay.id === props.id &&
        loaded.replay.requestId === props.request_id &&
        action.kind === "erasure" &&
        sameJson(action.target, props.target)
        ? {
            id: props.id,
            revision: 1,
            outcome: action.outcome,
            ...(action.counts ? { counts: action.counts } : {}),
          }
        : new ConflictError("idempotency_key_reused")
    }

    if (loaded.existing) {
      return new ConflictError("privacy_action_exists")
    }

    const state = await this.deps.requestsRepository.readState(props.request_id)

    if (!state) {
      return new NotFoundError("privacy_request_not_found")
    }

    const isVerified = state.request.isVerifiedBy(state.verification)
    const failure = state.request.checkAction({ kind: "erasure" }, isVerified)

    if (failure) {
      return failure
    }

    const requester = state.request.requester

    if (
      props.target.type === "employee" &&
      (requester.type !== "employee" || requester.employee_id !== props.target.employee_id)
    ) {
      return new ConflictError("privacy_erasure_target_mismatch")
    }

    if (
      props.target.type === "inquiry" &&
      props.blocked === null &&
      !state.request.scope.categories.includes("inquiry")
    ) {
      return new ConflictError("privacy_erasure_target_mismatch")
    }

    if (props.target.type === "shareholder" && requester.type !== "person") {
      return new ConflictError("privacy_erasure_target_mismatch")
    }

    if (
      props.target.type === "health" &&
      (requester.type !== "employee" ||
        requester.employee_id !== props.target.employee_id ||
        !state.request.scope.categories.includes("health") ||
        state.request.kind !== "erasure")
    ) {
      return new ConflictError("privacy_erasure_target_mismatch")
    }

    const prepared =
      props.target.type === "health" && props.blocked === null
        ? await this.deps.recordOwners.prepareHealthErasure({
            target: props.target,
            requestId: props.request_id,
            actionId: props.id,
            preview: !!props.prepare_approval,
          })
        : null

    if (prepared instanceof ApplicationError) {
      return prepared
    }

    if (prepared && props.prepare_approval) {
      return {
        counts: prepared.counts,
        procedure: prepared.procedure,
        approval_payload: prepared.approval_payload,
        document_count: prepared.document_count,
      }
    }

    const outcome: PrivacyErasure["outcome"] | ApplicationError =
      props.blocked !== null
        ? { type: "blocked", ...props.blocked }
        : prepared
          ? prepared.counts.erased > 0
            ? { type: "erased", revision: 1 }
            : prepared.counts.retained > 0
              ? {
                  type: "blocked",
                  reason_kind: "retention_period",
                  detail: "health_retention_not_elapsed",
                }
              : { type: "nothing_to_erase", detail: "not_found" }
          : await this.handOff(props.target, props.id, requester)

    if (outcome instanceof ApplicationError) {
      return outcome
    }

    const action = PrivacyActionEntity.record(
      new PrivacyActionValue({
        id: props.id,
        expected_revision: 0,
        request_id: props.request_id,
        action: {
          kind: "erasure",
          target: props.target,
          outcome,
          ...(prepared ? { counts: prepared.counts } : {}),
        },
      }),
      { request: state.request, isVerified },
    )

    if (action instanceof ApplicationError) {
      return action
    }

    const saved = prepared
      ? await this.deps.actionsRepository.save(
          action,
          props.key,
          state.revision,
          prepared.statements,
        )
      : await this.deps.actionsRepository.save(action, props.key, state.revision)

    if (saved instanceof ApplicationError) {
      return saved
    }

    return { ...saved, outcome, ...(prepared ? { counts: prepared.counts } : {}) }
  }

  /** 消去を所有する業務の手続きに渡し、結果を返す。 */
  private async handOff(
    target: PrivacyErasure["target"],
    actionId: string,
    requester: PrivacyRequestEntity["requester"],
  ): Promise<PrivacyErasure["outcome"] | ApplicationError> {
    switch (target.type) {
      case "employee":
        return this.deps.recordOwners.requestEmployeeErasure({
          employeeId: target.employee_id,
          templateCode: target.template_code,
          actionId,
        })
      case "inquiry":
        if (requester.type === "unknown") {
          return new ConflictError("privacy_erasure_target_mismatch")
        }

        return this.deps.recordOwners.eraseInquiry({
          requester,
          inquiryId: target.inquiry_id,
          basis: target.basis,
          actionId,
        })
      case "shareholder":
        return this.keepShareholder(target.shareholder_id, requester)
      case "health":
      case "other":
        return new ConflictError("privacy_erasure_owner_unknown")
    }
  }

  /**
   * 会社法121条と125条で、株主名簿は株主の氏名と住所を記載して本店に備え置く。記載は消さず、名簿の側の訂正と
   * 結び付けを外す版で扱う。
   */
  private async keepShareholder(
    shareholderId: string,
    requester: PrivacyRequestEntity["requester"],
  ): Promise<PrivacyErasure["outcome"] | ApplicationError> {
    const isLinked =
      requester.type === "person" &&
      (await this.deps.shareholderLinkAdapter.execute({
        personId: requester.person_id,
        shareholderId,
      }))

    if (!isLinked) {
      return new NotFoundError("shareholder_link_not_found")
    }

    return {
      type: "blocked",
      reason_kind: "statutory_retention",
      detail: "Kept in the shareholder register under the Companies Act articles 121 and 125",
    }
  }
}
