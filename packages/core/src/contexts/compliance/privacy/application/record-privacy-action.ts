import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import type { PrivacyActionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-action.repository"
import { type PrivacyCorrectionTarget } from "@open-base/core/compliance/privacy/lib/privacy-action-rules"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { PrivacyActionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-action.entity"
import { IsIdentityVerifiedService } from "@open-base/core/compliance/privacy/domain/services/is-identity-verified.service"

const isIdentityVerifiedService = new IsIdentityVerifiedService()

type Deps = Readonly<{
  /**
   * 訂正した版が所有する業務に記録されていることを確かめ、保存と同じバッチで同じ条件を確かめる文を返す。所有者を
   * 文字で持つ参照は確かめない。
   */
  checkCorrection: (
    target: PrivacyCorrectionTarget,
  ) => Promise<readonly WriteEffect[] | ApplicationError>
  requestsRepository: PrivacyRequestRepository
  actionsRepository: PrivacyActionRepository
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
    const loaded = await this.deps.actionsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const existing = loaded.existing

    if (replay) {
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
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

    const action = PrivacyActionEntity.record(omitKeys(props, ["key"]), {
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

    const references = [
      this.deps.requestsRepository.requireRevision(props.request_id, state.revision),
    ]

    if (props.action.kind === "correction") {
      const checked = await this.deps.checkCorrection(props.action.target)

      if (checked instanceof ApplicationError) {
        return checked
      }

      references.push(...checked)
    }

    return this.deps.actionsRepository.save(action, props.key, references)
  }
}
