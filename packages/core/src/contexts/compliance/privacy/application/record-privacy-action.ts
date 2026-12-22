import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import type { PrivacyActionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-action.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { HasPersonRevision } from "@open-base/core/external/person/interface/queries/has-person-revision"
import { PrivacyActionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-action.entity"
import { IsIdentityVerifiedService } from "@open-base/core/compliance/privacy/domain/services/is-identity-verified.service"

const isIdentityVerifiedService = new IsIdentityVerifiedService()

type Deps = Readonly<{
  requestsRepository: PrivacyRequestRepository
  actionsRepository: PrivacyActionRepository
  hasPersonRevision: HasPersonRevision
}>

type Props = Readonly<{
  id: string
  expected_revision: 0
  request_id: string
  action:
    | {
        kind: "correction"
        target:
          | { type: "person"; person_id: string; revision: number }
          | { type: "employee"; employee_id: string; revision: number }
          | { type: "inquiry_entry"; inquiry_id: string; entry_id: string }
          | { type: "other"; owner: string; reference: string }
        description: string
      }
    | {
        kind: "suspension"
        scope: "use" | "third_party_provision"
        categories: (
          | "other"
          | "contact"
          | "inquiry"
          | "identity"
          | "employment"
          | "transaction"
          | "provision_record"
        )[]
        description: string
        effective_on: string
      }
  key: string
  /** 訂正が従業員を指すとき、その版が会社に記録されているか。 */
  isEmployeeRevisionRecorded: boolean
  /** 訂正が問い合わせの経過を指すとき、読める問い合わせの訂正の経過か。 */
  isInquiryCorrectionRecorded: boolean
}>

/**
 * 訂正の参照か、利用や第三者への提供を止めた範囲を一件記録する。同じ冪等キーの再送は保存済みの記録を返し、内容が
 * 違えば拒否する。本人確認を済ませた終えていない請求に、種類に合う対応だけを足す。訂正は所有する業務の操作で行い、
 * ここではその版を確かめて参照だけを残す。
 */
export class RecordPrivacyAction {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = omitKeys(props, [
      "key",
      "isEmployeeRevisionRecorded",
      "isInquiryCorrectionRecorded",
    ])

    const loaded = await this.deps.actionsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const existing = loaded.existing

    if (replay) {
      return sameJson(replay.snapshot, command)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (existing) {
      return new ConflictError("privacy_action_exists")
    }

    const state = await this.deps.requestsRepository.readState(props.request_id)

    if (!state) {
      return new NotFoundError("privacy_request_not_found")
    }

    const action = PrivacyActionEntity.record(command, {
      requestRevision: state.revision,
      kind: state.request.kind,
      status: state.request.status,
      verified: isIdentityVerifiedService.isIdentityVerified(
        state.verification,
        state.request.agent !== null,
      ),
    })

    if (action instanceof ApplicationError) {
      return action
    }

    const target = props.action.kind === "correction" ? props.action.target : null

    if (
      target?.type === "person" &&
      !(await this.deps.hasPersonRevision.execute({
        id: target.person_id,
        revision: target.revision,
      }))
    ) {
      return new NotFoundError("person_revision_not_found")
    }

    if (target?.type === "employee" && !props.isEmployeeRevisionRecorded) {
      return new NotFoundError("employee_revision_not_found")
    }

    if (target?.type === "inquiry_entry" && !props.isInquiryCorrectionRecorded) {
      return new NotFoundError("inquiry_correction_not_found")
    }

    return this.deps.actionsRepository.save(action, props.key)
  }
}
