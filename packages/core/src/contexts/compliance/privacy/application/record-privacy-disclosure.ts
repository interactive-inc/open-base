import type { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import type { PrivacyActionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-action.repository"
import {
  type PrivacyDisclosureReference,
  type PrivacyDisclosureSource,
} from "@open-base/core/compliance/privacy/lib/privacy-action-rules"
import { type PrivacyRequester } from "@open-base/core/compliance/privacy/domain/values/privacy-request.value"
import { sameJson } from "@open-base/core/lib/object/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PrivacyActionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-action.entity"
import { PrivacyActionService } from "@open-base/core/compliance/privacy/domain/services/privacy-action.service"
import { IsIdentityVerifiedService } from "@open-base/core/compliance/privacy/domain/services/is-identity-verified.service"

const isIdentityVerifiedService = new IsIdentityVerifiedService()
const privacyActionService = new PrivacyActionService()

type Deps = Readonly<{
  /** 請求者の記録を書き出し、書き出した識別子と版を返す。書き出しは返す前に監査に残す。 */
  exportSource: (
    source: PrivacyDisclosureSource,
    requester: PrivacyRequester,
  ) => Promise<PrivacyExport | PrivacyExportFailure>
  requestsRepository: PrivacyRequestRepository
  actionsRepository: PrivacyActionRepository
}>

export type PrivacyExportFailure = "privacy_requester_not_linked" | "privacy_disclosure_too_large"

/** 書き出した結果。参照は記録に残し、中身は応答で一度だけ返す。 */
export type PrivacyExport = Readonly<{ reference: PrivacyDisclosureReference; exported: unknown }>

type Props = Readonly<{
  id: string
  request_id: string
  sources: ("inquiry" | "shareholder" | "provision")[]
  key: string
}>

/**
 * 開示の請求に応じて請求者の記録を書き出し、書き出した記録の識別子と版だけを対応の記録に残す。同じ冪等キーの再送は
 * 記録済みの参照を返し、書き出し直さない。本人確認を済ませた終えていない開示の請求に限り、書き出しの前に確かめる。
 */
export class RecordPrivacyDisclosure {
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
        action.kind === "disclosure" &&
        sameJson(
          action.references.map((reference) => reference.source),
          props.sources,
        )
        ? {
            id: props.id,
            revision: replay.revision,
            references: action.references,
            exported: null,
          }
        : "idempotency_key_reused"
    }
    if (existing) return "privacy_action_exists"
    const state = await this.deps.requestsRepository.readState(props.request_id)
    if (!state) return "privacy_request_not_found"
    const context = {
      kind: state.request.kind,
      status: state.request.status,
      verified: isIdentityVerifiedService.isIdentityVerified(
        state.verification,
        state.request.agent !== null,
      ),
    }
    const failure = privacyActionService.checkPrivacyAction(context, {
      kind: "disclosure",
      sources: props.sources,
    })
    if (failure) return failure
    const exports: PrivacyExport[] = []
    for (const source of props.sources) {
      const exported = await this.deps.exportSource(source, state.request.requester)
      if (typeof exported === "string") return exported
      exports.push(exported)
    }
    const references = exports.map((item) => item.reference)
    const action = PrivacyActionEntity.record(
      {
        id: props.id,
        expected_revision: 0,
        request_id: props.request_id,
        action: { kind: "disclosure", references },
      },
      context,
    )
    if (typeof action === "string") return action
    const saved = await this.deps.actionsRepository.save(action, props.key, [
      this.deps.requestsRepository.requireRevision(props.request_id, state.revision),
    ])
    if (typeof saved === "string") return saved
    return {
      ...saved,
      references,
      exported: Object.fromEntries(exports.map((item) => [item.reference.source, item.exported])),
    }
  }
}
