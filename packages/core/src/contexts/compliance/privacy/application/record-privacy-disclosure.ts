import {
  ApplicationError,
  ConflictError,
  NotFoundError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import type { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import type { PrivacyActionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-action.repository"
import {
  type PrivacyDisclosureReference,
  type PrivacyDisclosureSource,
} from "@open-base/core/compliance/privacy/lib/privacy-action-rules"
import { type PrivacyRequester } from "@open-base/core/compliance/privacy/domain/values/privacy-request.value"
import { privacyFieldsRules } from "@open-base/core/compliance/privacy/lib/privacy-fields-rules"
import type { PrivacyProvisionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-provision.repository"
import type { PrivacyRecordOwners } from "@open-base/core/compliance/privacy/interface/ports/privacy-record-owners"
import type { ReadShareholder } from "@open-base/core/governance/shareholder/interface/queries/read-shareholder"
import type { ReadShareholdersLinkedTo } from "@open-base/core/governance/shareholder/interface/queries/read-shareholders-linked-to"
import { sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PrivacyActionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-action.entity"
import { PrivacyActionService } from "@open-base/core/compliance/privacy/domain/services/privacy-action.service"
import { IsIdentityVerifiedService } from "@open-base/core/compliance/privacy/domain/services/is-identity-verified.service"

const isIdentityVerifiedService = new IsIdentityVerifiedService()
const privacyActionService = new PrivacyActionService()

type Deps = Readonly<{
  requestsRepository: PrivacyRequestRepository
  actionsRepository: PrivacyActionRepository
  provisionsRepository: PrivacyProvisionRepository
  readShareholdersLinkedTo: ReadShareholdersLinkedTo
  readShareholder: ReadShareholder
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
        : new ConflictError("idempotency_key_reused")
    }

    if (existing) {
      return new ConflictError("privacy_action_exists")
    }

    const state = await this.deps.requestsRepository.readState(props.request_id)

    if (!state) {
      return new NotFoundError("privacy_request_not_found")
    }

    const context = {
      requestRevision: state.revision,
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
      {
        id: props.id,
        expected_revision: 0,
        request_id: props.request_id,
        action: { kind: "disclosure", references },
      },
      context,
    )

    if (action instanceof ApplicationError) {
      return action
    }

    const saved = await this.deps.actionsRepository.save(action, props.key)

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
    source: PrivacyDisclosureSource,
    requester: PrivacyRequester,
  ): Promise<PrivacyExport | ApplicationError> {
    if (source === "provision") {
      return this.exportProvisions(requester)
    }

    if (requester.type !== "person") {
      return new ConflictError("privacy_requester_not_linked")
    }

    if (source === "shareholder") {
      return this.exportShareholders(requester.person_id)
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
    requester: PrivacyRequester,
  ): Promise<PrivacyExport | ApplicationError> {
    if (requester.type === "unknown") {
      return new ConflictError("privacy_requester_not_linked")
    }

    const records = await this.deps.provisionsRepository.referencesOf(requester)

    if (records.length > privacyFieldsRules.MAX_PRIVACY_DISCLOSURE_RECORDS) {
      return new ConflictError("privacy_disclosure_too_large")
    }

    return {
      reference: { source: "provision", records, withheld: 0 },
      exported: await this.deps.provisionsRepository.export(records),
    }
  }

  private async exportShareholders(personId: string): Promise<PrivacyExport | ApplicationError> {
    const linked = await this.deps.readShareholdersLinkedTo.execute({
      subject: { type: "person", person_id: personId },
    })

    if (linked.length > privacyFieldsRules.MAX_PRIVACY_DISCLOSURE_RECORDS) {
      return new ConflictError("privacy_disclosure_too_large")
    }

    const records: Array<{ id: string; revision: number }> = []
    const exported: unknown[] = []

    for (const link of linked) {
      const entry = await this.deps.readShareholder.execute({
        id: link.shareholder_id,
        personal: true,
      })

      // 結び付けを読んだ後に記載が消えることは無い。読めなければ書き出さずに止める。
      if (!entry) {
        return new UnavailableError("shareholder_register_unavailable")
      }

      records.push({ id: entry.shareholder.id, revision: entry.shareholder.revision })
      exported.push(entry)
    }

    return { reference: { source: "shareholder", records, withheld: 0 }, exported }
  }
}
