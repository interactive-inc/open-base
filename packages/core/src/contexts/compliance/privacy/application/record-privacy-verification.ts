import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import type { PrivacyVerificationRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-verification.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PrivacyVerificationValue } from "@open-base/core/compliance/privacy/domain/values/privacy-verification.value"
import { PrivacyVerificationEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-verification.entity"

type Deps = Readonly<{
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
  now: Date
  /** 要求が人の本人から来たか。 */
  recordedByHuman: boolean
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
    const command = new PrivacyVerificationValue(omitKeys(props, ["key", "now", "recordedByHuman"]))
    const loaded = await this.deps.verificationsRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isSameAs(command)
        ? { id: props.id, revision: 1 }
        : new ConflictError("idempotency_key_reused")
    }

    if (loaded.existing) {
      return new ConflictError("privacy_verification_exists")
    }

    const state = await this.deps.requestsRepository.readState(props.request_id)

    if (!state) {
      return new NotFoundError("privacy_request_not_found")
    }

    const verification = PrivacyVerificationEntity.record(command, {
      request: state.request,
      now: props.now,
      recordedByHuman: props.recordedByHuman,
    })

    if (verification instanceof ApplicationError) {
      return verification
    }

    return this.deps.verificationsRepository.save(verification, props.key, state.revision)
  }
}
