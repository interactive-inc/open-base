import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import type { PrivacyVerificationRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-verification.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PrivacyVerificationEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-verification.entity"

type Deps = Readonly<{
  now: Date
  recordedByHuman: boolean
  requestsRepository: PrivacyRequestRepository
  verificationsRepository: PrivacyVerificationRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: 0
  request_id: string
  subject: "requester" | "agent"
  method:
    | "other"
    | "in_person_document"
    | "mailed_document"
    | "registered_account"
    | "registered_phone_callback"
  result: "verified" | "failed"
  verified_at: string
  note: string | null
  key: string
}>

/**
 * 本人確認を一件記録する。同じ冪等キーの再送は保存済みの記録を返し、内容が違えば拒否する。読んだ請求の版が保存の時にも
 * 最新であることを同じバッチで確かめる。
 */
export class RecordPrivacyVerification {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.verificationsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const existing = loaded.existing
    if (replay)
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    if (existing) return new ConflictError("privacy_verification_exists")
    const state = await this.deps.requestsRepository.readState(props.request_id)
    if (!state) return new NotFoundError("privacy_request_not_found")
    const verification = PrivacyVerificationEntity.record(omitKeys(props, ["key"]), {
      status: state.request.status,
      hasAgent: state.request.agent !== null,
      now: this.deps.now,
      recordedByHuman: this.deps.recordedByHuman,
    })
    if (verification instanceof ApplicationError) return verification
    return this.deps.verificationsRepository.save(verification, props.key, [
      this.deps.requestsRepository.requireRevision(props.request_id, state.revision),
    ])
  }
}
