import {
  ApplicationError,
  ConflictError,
  NotFoundError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import type { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import type { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { PrivacyRequestEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-request.entity"
import { IsIdentityVerifiedService } from "@open-base/core/compliance/privacy/domain/services/is-identity-verified.service"

const isIdentityVerifiedService = new IsIdentityVerifiedService()

type Deps = Readonly<{
  requestsRepository: PrivacyRequestRepository
  approval: VerifyApprovedSubmission
  isKnownPerson: IsKnownPerson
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
  now: Date
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  decidedByHuman: boolean
  accountId: string
  procedure: string | undefined
  /** 請求者が従業員のとき、今日の名簿にいるか。 */
  isRequesterEmployeeKnown: boolean
}>

/**
 * 個人情報の請求の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。最初の版では台帳の
 * 請求者を確かめる。応じない部分を含めて終える版は、案を書いた直前の版をその版を記録した人が申請し、本人とも代理とも
 * 異なる人が承認したことを確かめる。対応済みと一部の対応は本人確認を済ませてから記録する。
 */
export class RecordPrivacyRequest {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = omitKeys(props, [
      "key",
      "now",
      "decidedByHuman",
      "accountId",
      "procedure",
      "isRequesterEmployeeKnown",
    ])

    const loaded = await this.deps.requestsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const state = loaded.state

    if (replay) {
      return sameJson(replay.snapshot, command)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const latest = state?.request ?? null
    const applicationNumber = props.response?.application_number ?? null

    const authorization =
      state &&
      latest?.proposal &&
      PrivacyRequestEntity.isNonCompliance(props.status) &&
      applicationNumber !== null
        ? await this.deps.approval.execute({
            number: applicationNumber,
            author: state.actorAccountId,
            submittedAt: state.recordedAt,
            accountId: props.accountId,
            procedure: props.procedure,
            at: props.now,
          })
        : null

    if (authorization instanceof UnavailableError) {
      return new UnavailableError("privacy_approval_unavailable", undefined, {
        cause: authorization,
      })
    }

    if (authorization instanceof ApplicationError) {
      return new ConflictError("privacy_approval_invalid", undefined, { cause: authorization })
    }

    const request = PrivacyRequestEntity.change(latest, command, {
      now: props.now,
      decidedByHuman: props.decidedByHuman,
      verified: state
        ? isIdentityVerifiedService.isIdentityVerified(
            state.verification,
            state.request.agent !== null,
          )
        : false,
      approval: authorization?.approval ?? null,
    })

    if (request instanceof ApplicationError) {
      return request
    }

    if (
      !latest &&
      props.requester.type === "person" &&
      !(await this.deps.isKnownPerson.execute({ id: props.requester.person_id }))
    ) {
      return new NotFoundError("person_not_found")
    }

    if (!latest && props.requester.type === "employee" && !props.isRequesterEmployeeKnown) {
      return new NotFoundError("employee_not_found")
    }

    return this.deps.requestsRepository.save(request, props.key)
  }
}
