import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import { type PrivacyRequester } from "@open-base/core/compliance/privacy/domain/values/privacy-request.value"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { PrivacyRequestEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-request.entity"
import { IsIdentityVerifiedService } from "@open-base/core/compliance/privacy/domain/services/is-identity-verified.service"

const isIdentityVerifiedService = new IsIdentityVerifiedService()

type Deps = Readonly<{
  now: Date
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  decidedByHuman: boolean
  /** 請求者が台帳にいることを確かめ、保存と同じバッチで同じ条件を確かめる文を返す。台帳にいない人は確かめない。 */
  checkRequester: (
    requester: PrivacyRequester,
  ) => Promise<readonly WriteEffect[] | ApplicationError>
  /** 申請番号の承認を、案を書いた版を記録した人とその時刻で確かめる。 */
  authorize: (
    number: number,
    author: string,
    submittedAt: string,
  ) => Promise<{ approval: ApprovedSubmission; guard: WriteEffect }>
  requestsRepository: PrivacyRequestRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  kind:
    | "correction"
    | "suspension"
    | "disclosure"
    | "erasure"
    | "third_party_stop"
    | "provision_record_disclosure"
  requester:
    | { type: "person"; person_id: string }
    | { type: "employee"; employee_id: string }
    | { type: "unknown"; name: string; contact: string | null }
  agent: {
    kind: "legal_representative" | "delegated_agent"
    name: string
    authority_evidence:
      | "other"
      | "family_register"
      | "guardianship_registration"
      | "power_of_attorney"
  } | null
  scope: {
    description: string
    categories: (
      | "other"
      | "contact"
      | "inquiry"
      | "identity"
      | "employment"
      | "transaction"
      | "provision_record"
    )[]
  }
  received_at: string
  due_on: string | null
  status:
    | "received"
    | "in_progress"
    | "withdrawn"
    | "verifying"
    | "responded"
    | "partially_responded"
    | "refused"
  proposal: { status: "partially_responded" | "refused"; non_compliance_reason: string } | null
  response: {
    summary: string
    non_compliance_reason: string | null
    application_number: number | null
  } | null
  reason: string
  key: string
}>

/**
 * 個人情報の請求の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。最初の版では台帳の
 * 請求者を確かめる。応じない部分を含めて終える版は、案を書いた直前の版をその版を記録した人が申請し、本人とも代理とも
 * 異なる人が承認したことを合成側で確かめ、同じバッチで照合する。対応済みと一部の対応は本人確認を済ませてから記録する。
 */
export class RecordPrivacyRequest {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.requestsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const state = loaded.state
    if (replay)
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    const latest = state?.request ?? null
    const applicationNumber = props.response?.application_number ?? null
    const authorization =
      state &&
      latest?.proposal &&
      PrivacyRequestEntity.isNonCompliance(props.status) &&
      applicationNumber !== null
        ? await this.deps.authorize(applicationNumber, state.actorAccountId, state.recordedAt)
        : null
    const request = PrivacyRequestEntity.change(latest, omitKeys(props, ["key"]), {
      now: this.deps.now,
      decidedByHuman: this.deps.decidedByHuman,
      verified: state
        ? isIdentityVerifiedService.isIdentityVerified(
            state.verification,
            state.request.agent !== null,
          )
        : false,
      approval: authorization?.approval ?? null,
    })
    if (request instanceof ApplicationError) return request
    const references: WriteEffect[] = authorization ? [authorization.guard] : []
    if (!latest) {
      const requester = await this.deps.checkRequester(props.requester)
      if (requester instanceof ApplicationError) return requester
      references.push(...requester)
    }
    return this.deps.requestsRepository.save(request, props.key, references)
  }
}
