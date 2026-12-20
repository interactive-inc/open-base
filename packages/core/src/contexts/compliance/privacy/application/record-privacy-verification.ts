import {
  privacyVerificationCommandSchema,
  type PrivacyVerificationCommand,
} from "@open-base/core/compliance/privacy/domain/privacy-command"
import { PrivacyVerificationEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-verification.entity"
import type { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import type { PrivacyVerificationRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-verification.repository"

type Context = Readonly<{
  requests: Pick<PrivacyRequestRepository, "readState" | "requireRevision">
  verifications: Pick<PrivacyVerificationRepository, "load" | "save">
}>

/** 合成側が要求の主体から用意する。 */
export type PrivacyVerificationPreparation = Readonly<{ now: Date; recordedByHuman: boolean }>

/**
 * 本人確認を一件記録する。同じ冪等キーの再送は保存済みの記録を返し、内容が違えば拒否する。読んだ請求の版が保存の時にも
 * 最新であることを同じバッチで確かめる。
 */
export async function recordPrivacyVerification(
  c: Context,
  input: PrivacyVerificationCommand,
  key: string,
  preparation: PrivacyVerificationPreparation,
) {
  const command = privacyVerificationCommandSchema.parse(input)
  const { replay, existing } = await c.verifications.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if (existing) return "privacy_verification_exists"
  const state = await c.requests.readState(command.request_id)
  if (!state) return "privacy_request_not_found"
  const verification = PrivacyVerificationEntity.record(command, {
    status: state.request.status,
    hasAgent: state.request.agent !== null,
    now: preparation.now,
    recordedByHuman: preparation.recordedByHuman,
  })
  if (typeof verification === "string") return verification
  return c.verifications.save(verification, key, [
    c.requests.requireRevision(command.request_id, state.revision),
  ])
}
