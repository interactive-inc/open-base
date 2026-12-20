import {
  privacyErasureCommandSchema,
  type PrivacyErasureCommand,
  type PrivacyErasureOutcome,
  type PrivacyErasureTarget,
  type PrivacyRequester,
} from "@open-base/core/compliance/privacy/domain/privacy-command"
import { PrivacyActionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-action.entity"
import { checkPrivacyAction } from "@open-base/core/compliance/privacy/domain/policies/privacy-action.policy"
import { isIdentityVerified } from "@open-base/core/compliance/privacy/domain/policies/is-identity-verified.policy"
import type { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import type { PrivacyActionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-action.repository"

type Context = Readonly<{
  requests: Pick<PrivacyRequestRepository, "readState" | "requireRevision">
  actions: Pick<PrivacyActionRepository, "load" | "save">
}>

export type PrivacyHandOffFailure =
  | "employee_not_found"
  | "employee_account_not_found"
  | "inquiry_not_found"
  | "shareholder_link_not_found"

/** 合成側が消去を所有する業務の公開操作から用意する。 */
export type PrivacyErasurePreparation = Readonly<{
  /**
   * 消去を所有する業務の手続きに渡し、結果を返す。従業員は個人データの消去の申請、問い合わせは問い合わせの消去。
   * 株主名簿の記載は請求者の人物に今結び付いていることを確かめ、名簿に残す義務による消せない理由を返す。同じ記録の
   * 識別子で何度呼んでも、所有する業務の側で一度だけ受け付ける。
   */
  handOff: (
    target: Exclude<PrivacyErasureTarget, { type: "other" }>,
    actionId: string,
    requester: PrivacyRequester,
  ) => Promise<PrivacyErasureOutcome | PrivacyHandOffFailure>
}>

/**
 * 消去の請求に応じて、消去を所有する業務の手続きに引き渡し、結果を対応の記録に残す。この業務は記録を直接消さない。
 * 保全や法定の保存の義務で消せないと分かっているときは、引き渡さず理由だけを残す。所有者を文字で持つ記録は引き渡し先が
 * 無いため、消せない理由だけを残せる。従業員の消去は請求者の従業員に、株主名簿の記載は請求者が社外の人物の請求に限る。同じ冪等キーの再送は記録済みの結果を返す。
 */
export async function handOffPrivacyErasure(
  c: Context,
  input: PrivacyErasureCommand,
  key: string,
  preparation: PrivacyErasurePreparation,
) {
  const command = privacyErasureCommandSchema.parse(input)
  const { replay, existing } = await c.actions.load(command.id, key)
  if (replay) {
    const action = replay.snapshot.action
    return replay.snapshot.request_id === command.request_id &&
      action.kind === "erasure" &&
      JSON.stringify(action.target) === JSON.stringify(command.target)
      ? { id: command.id, revision: replay.revision, outcome: action.outcome }
      : "idempotency_key_reused"
  }
  if (existing) return "privacy_action_exists"
  const state = await c.requests.readState(command.request_id)
  if (!state) return "privacy_request_not_found"
  const context = {
    kind: state.request.kind,
    status: state.request.status,
    verified: isIdentityVerified(state.verification, state.request.agent !== null),
  }
  const failure = checkPrivacyAction(context, { kind: "erasure" })
  if (failure) return failure
  const { target, blocked } = command
  const requester = state.request.requester
  if (
    target.type === "employee" &&
    (requester.type !== "employee" || requester.employee_id !== target.employee_id)
  )
    return "privacy_erasure_target_mismatch"
  if (target.type === "shareholder" && requester.type !== "person")
    return "privacy_erasure_target_mismatch"
  let outcome: PrivacyErasureOutcome
  if (blocked !== null) outcome = { type: "blocked", ...blocked }
  else if (target.type === "other") return "privacy_erasure_owner_unknown"
  else {
    const result = await preparation.handOff(target, command.id, requester)
    if (typeof result === "string") return result
    outcome = result
  }
  const action = PrivacyActionEntity.record(
    {
      id: command.id,
      expected_revision: 0,
      request_id: command.request_id,
      action: { kind: "erasure", target, outcome },
    },
    context,
  )
  if (typeof action === "string") return action
  const saved = await c.actions.save(action, key, [
    c.requests.requireRevision(command.request_id, state.revision),
  ])
  if (typeof saved === "string") return saved
  return { ...saved, outcome }
}
