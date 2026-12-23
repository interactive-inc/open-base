import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import type { PrivacyActionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-action.repository"
import { PrivacyActionValue } from "@open-base/core/compliance/privacy/domain/values/privacy-action.value"
import type { PrivacyRequestEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-request.entity"
import type { PrivacyProvisionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-provision.repository"
import type { PrivacyRecordOwners } from "@open-base/core/compliance/privacy/infrastructure/adapters/privacy-record-owners"
import type { PrivacyShareholderExportAdapter } from "@open-base/core/compliance/privacy/infrastructure/adapters/privacy-shareholder-export.adapter"
import { sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PrivacyActionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-action.entity"

type PrivacyDisclosureReference = Extract<
  PrivacyActionEntity["action"],
  { kind: "disclosure" }
>["references"][number]

type Deps = Readonly<{
  requestsRepository: PrivacyRequestRepository
  actionsRepository: PrivacyActionRepository
  provisionsRepository: PrivacyProvisionRepository
  shareholderExportAdapter: PrivacyShareholderExportAdapter
  recordOwners: PrivacyRecordOwners
}>

/** 書き出した結果。参照は記録に残し、中身は応答で一度だけ返す。 */
type PrivacyExport = Readonly<{ reference: PrivacyDisclosureReference; exported: unknown }>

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

    if (loaded.replay) {
      const action = loaded.replay.action

      return loaded.replay.requestId === props.request_id &&
        action.kind === "disclosure" &&
        sameJson(
          action.references.map((reference) => reference.source),
          props.sources,
        )
        ? {
            id: props.id,
            revision: 1,
            references: action.references,
            exported: null,
          }
        : new ConflictError("idempotency_key_reused")
    }

    if (loaded.existing) {
      return new ConflictError("privacy_action_exists")
    }

    const state = await this.deps.requestsRepository.readState(props.request_id)

    if (!state) {
      return new NotFoundError("privacy_request_not_found")
    }

    const isVerified = state.request.isVerifiedBy(state.verification)

    const failure = state.request.checkAction(
      { kind: "disclosure", sources: props.sources },
      isVerified,
    )

    if (failure) {
      return failure
    }

    const exports: PrivacyExport[] = []

    for (const source of props.sources) {
      const exported = await this.exportSource(source, state.request.requester)

      if (exported instanceof ApplicationError) {
        return exported
      }

      exports.push(exported)
    }

    const references = exports.map((item) => item.reference)

    const action = PrivacyActionEntity.record(
      new PrivacyActionValue({
        id: props.id,
        expected_revision: 0,
        request_id: props.request_id,
        action: { kind: "disclosure", references },
      }),
      { request: state.request, isVerified },
    )

    if (action instanceof ApplicationError) {
      return action
    }

    const saved = await this.deps.actionsRepository.save(action, props.key, state.revision)

    if (saved instanceof ApplicationError) {
      return saved
    }

    return {
      ...saved,
      references,
      exported: Object.fromEntries(exports.map((item) => [item.reference.source, item.exported])),
    }
  }

  /** 請求者の記録を書き出す。書き出しは返す前に、所有する業務の側で監査に残す。 */
  private async exportSource(
    source: PrivacyDisclosureReference["source"],
    requester: PrivacyRequestEntity["requester"],
  ): Promise<PrivacyExport | ApplicationError> {
    if (source === "provision") {
      return this.exportProvisions(requester)
    }

    if (requester.type !== "person") {
      return new ConflictError("privacy_requester_not_linked")
    }

    if (source === "shareholder") {
      const shareholders = await this.deps.shareholderExportAdapter.execute({
        personId: requester.person_id,
      })

      if (shareholders instanceof ApplicationError) {
        return shareholders
      }

      return {
        reference: { source, records: shareholders.records, withheld: 0 },
        exported: shareholders.exported,
      }
    }

    const inquiries = await this.deps.recordOwners.exportInquiries({
      personId: requester.person_id,
    })

    if (inquiries instanceof ApplicationError) {
      return inquiries
    }

    return {
      reference: { source, records: inquiries.records, withheld: inquiries.withheld },
      exported: inquiries.exported,
    }
  }

  private async exportProvisions(
    requester: PrivacyRequestEntity["requester"],
  ): Promise<PrivacyExport | ApplicationError> {
    if (requester.type === "unknown") {
      return new ConflictError("privacy_requester_not_linked")
    }

    const records = await this.deps.provisionsRepository.referencesOf(requester)

    if (records.length > PrivacyActionValue.MAX_DISCLOSURE_RECORDS) {
      return new ConflictError("privacy_disclosure_too_large")
    }

    return {
      reference: { source: "provision", records, withheld: 0 },
      exported: await this.deps.provisionsRepository.export(records),
    }
  }
}
