import {
  privacyActionCommandSchema,
  type PrivacyActionCommand,
  type PrivacyCorrectionTarget,
} from "@open-base/core/compliance/privacy/domain/privacy-command"
import { PrivacyActionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-action.entity"
import { isIdentityVerified } from "@open-base/core/compliance/privacy/domain/policies/is-identity-verified.policy"
import type { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import type { PrivacyActionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-action.repository"

type Context = Readonly<{
  requests: Pick<PrivacyRequestRepository, "readState" | "requireRevision">
  actions: Pick<PrivacyActionRepository, "load" | "save">
}>

export type PrivacyCorrectionFailure =
  | "person_revision_not_found"
  | "employee_revision_not_found"
  | "inquiry_correction_not_found"

/** 合成側が訂正を所有する業務の公開操作から用意する。 */
export type PrivacyActionPreparation = Readonly<{
  /**
   * 訂正した版が所有する業務に記録されていることを確かめ、保存と同じバッチで同じ条件を確かめる文を返す。所有者を
   * 文字で持つ参照は確かめない。
   */
  checkCorrection: (
    target: PrivacyCorrectionTarget,
  ) => Promise<readonly D1PreparedStatement[] | PrivacyCorrectionFailure>
}>

/**
 * 訂正の参照か、利用や第三者への提供を止めた範囲を一件記録する。同じ冪等キーの再送は保存済みの記録を返し、内容が
 * 違えば拒否する。本人確認を済ませた終えていない請求に、種類に合う対応だけを足す。訂正は所有する業務の操作で行い、
 * ここではその版を確かめて参照だけを残す。
 */
export async function recordPrivacyAction(
  c: Context,
  input: PrivacyActionCommand,
  key: string,
  preparation: PrivacyActionPreparation,
) {
  const command = privacyActionCommandSchema.parse(input)
  const { replay, existing } = await c.actions.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if (existing) return "privacy_action_exists"
  const state = await c.requests.readState(command.request_id)
  if (!state) return "privacy_request_not_found"
  const action = PrivacyActionEntity.record(command, {
    kind: state.request.kind,
    status: state.request.status,
    verified: isIdentityVerified(state.verification, state.request.agent !== null),
  })
  if (typeof action === "string") return action
  const references = [c.requests.requireRevision(command.request_id, state.revision)]
  if (command.action.kind === "correction") {
    const checked = await preparation.checkCorrection(command.action.target)
    if (typeof checked === "string") return checked
    references.push(...checked)
  }
  return c.actions.save(action, key, references)
}
