import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import type { PrivacyActionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-action.repository"
import {
  type PrivacyErasureOutcome,
  type PrivacyErasureTarget,
} from "@open-base/core/compliance/privacy/lib/privacy-action-rules"
import { type PrivacyRequester } from "@open-base/core/compliance/privacy/domain/values/privacy-request.value"
import { sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PrivacyActionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-action.entity"
import { PrivacyActionService } from "@open-base/core/compliance/privacy/domain/services/privacy-action.service"
import { IsIdentityVerifiedService } from "@open-base/core/compliance/privacy/domain/services/is-identity-verified.service"

const isIdentityVerifiedService = new IsIdentityVerifiedService()
const privacyActionService = new PrivacyActionService()

type Deps = Readonly<{
  /**
   * 消去を所有する業務の手続きに渡し、結果を返す。従業員は個人データの消去の申請、問い合わせは問い合わせの消去。
   * 株主名簿の記載は請求者の人物に今結び付いていることを確かめ、名簿に残す義務による消せない理由を返す。同じ記録の
   * 識別子で何度呼んでも、所有する業務の側で一度だけ受け付ける。
   */
  handOff: (
    target: Exclude<PrivacyErasureTarget, { type: "other" }>,
    actionId: string,
    requester: PrivacyRequester,
  ) => Promise<PrivacyErasureOutcome | ApplicationError>
  requestsRepository: PrivacyRequestRepository
  actionsRepository: PrivacyActionRepository
}>

type Props = Readonly<{
  id: string
  request_id: string
  target:
    | { type: "employee"; employee_id: string; template_code: string }
    | { type: "inquiry"; inquiry_id: string; basis: "retention_expired" | "individual_number" }
    | { type: "shareholder"; shareholder_id: string }
    | { type: "other"; owner: string; description: string }
  blocked: { reason_kind: "other" | "legal_hold" | "statutory_retention"; detail: string } | null
  key: string
}>

/**
 * 消去の請求に応じて、消去を所有する業務の手続きに引き渡し、結果を対応の記録に残す。この業務は記録を直接消さない。
 * 保全や法定の保存の義務で消せないと分かっているときは、引き渡さず理由だけを残す。所有者を文字で持つ記録は引き渡し先が
 * 無いため、消せない理由だけを残せる。従業員の消去は請求者の従業員に、株主名簿の記載は請求者が社外の人物の請求に限る。同じ冪等キーの再送は記録済みの結果を返す。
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
    const replay = loaded.replay
    const existing = loaded.existing

    if (replay) {
      const action = replay.snapshot.action

      return replay.snapshot.request_id === props.request_id &&
        action.kind === "erasure" &&
        sameJson(action.target, props.target)
        ? { id: props.id, revision: replay.revision, outcome: action.outcome }
        : new ConflictError("idempotency_key_reused")
    }

    if (existing) {
      return new ConflictError("privacy_action_exists")
    }

    const state = await this.deps.requestsRepository.readState(props.request_id)

    if (!state) {
      return new NotFoundError("privacy_request_not_found")
    }

    const context = {
      kind: state.request.kind,
      status: state.request.status,
      verified: isIdentityVerifiedService.isIdentityVerified(
        state.verification,
        state.request.agent !== null,
      ),
    }

    const failure = privacyActionService.checkPrivacyAction(context, { kind: "erasure" })

    if (failure) {
      return failure
    }

    const target = props.target
    const blocked = props.blocked
    const requester = state.request.requester

    if (
      target.type === "employee" &&
      (requester.type !== "employee" || requester.employee_id !== target.employee_id)
    ) {
      return new ConflictError("privacy_erasure_target_mismatch")
    }

    if (target.type === "shareholder" && requester.type !== "person") {
      return new ConflictError("privacy_erasure_target_mismatch")
    }

    let outcome: PrivacyErasureOutcome

    if (blocked !== null) {
      outcome = { type: "blocked", ...blocked }
    } else if (target.type === "other") {
      return new ConflictError("privacy_erasure_owner_unknown")
    } else {
      const result = await this.deps.handOff(target, props.id, requester)

      if (result instanceof ApplicationError) {
        return result
      }

      outcome = result
    }

    const action = PrivacyActionEntity.record(
      {
        id: props.id,
        expected_revision: 0,
        request_id: props.request_id,
        action: { kind: "erasure", target, outcome },
      },
      context,
    )

    if (action instanceof ApplicationError) {
      return action
    }

    const saved = await this.deps.actionsRepository.save(action, props.key, [
      this.deps.requestsRepository.requireRevision(props.request_id, state.revision),
    ])

    if (saved instanceof ApplicationError) {
      return saved
    }

    return { ...saved, outcome }
  }
}
