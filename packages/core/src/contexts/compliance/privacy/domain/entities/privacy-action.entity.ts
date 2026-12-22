import type { ApplicationError } from "@open-base/core/lib/errors"
import {
  privacyActionRules,
  type StoredPrivacyAction,
} from "@open-base/core/compliance/privacy/lib/privacy-action-rules"
import {
  PrivacyActionService,
  type PrivacyActionContext,
} from "@open-base/core/compliance/privacy/domain/services/privacy-action.service"

const privacyActionService = new PrivacyActionService()

type PrivacyRemedy =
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
        | "identity"
        | "employment"
        | "inquiry"
        | "transaction"
        | "provision_record"
      )[]
      description: string
      effective_on: string
    }
  | {
      kind: "disclosure"
      references: {
        source: "inquiry" | "provision" | "shareholder"
        records: { id: string; revision: number }[]
        withheld: number
      }[]
    }
  | {
      kind: "erasure"
      target:
        | { type: "employee"; employee_id: string; template_code: string }
        | { type: "inquiry"; inquiry_id: string; basis: "retention_expired" | "individual_number" }
        | { type: "shareholder"; shareholder_id: string }
        | { type: "other"; owner: string; description: string }
      outcome:
        | { type: "handed_off"; application_number: number; preserved_count: number }
        | { type: "erased"; revision: number }
        | { type: "nothing_to_erase"; detail: "already_erased" | "not_found" }
        | {
            type: "blocked"
            reason_kind: "other" | "legal_hold" | "statutory_retention" | "retention_period"
            detail: string
          }
    }

type Props = Readonly<{
  id: string
  requestId: string
  /** 記録の前に読んだ請求の版。 */
  requestRevision: number
  action: PrivacyRemedy
}>

/**
 * 請求に応じて行ったことの一件。追記だけで版を足さない。開示は書き出した記録の識別子と版、訂正は所有する業務で訂正した
 * 版、利用の停止は止めた範囲、消去は引き渡した先と結果を持ち、記録の中身は写さない。
 */
export class PrivacyActionEntity {
  readonly id
  readonly requestId
  readonly requestRevision
  readonly action

  private constructor(props: Props) {
    this.id = props.id
    this.requestId = props.requestId
    this.requestRevision = props.requestRevision
    this.action = props.action
    Object.freeze(this)
  }

  static record(
    input: StoredPrivacyAction,
    context: PrivacyActionContext & Readonly<{ requestRevision: number }>,
  ): PrivacyActionEntity | ApplicationError {
    const next = Object.freeze(privacyActionRules.storedPrivacyActionSchema.parse(input))

    const failure = privacyActionService.checkPrivacyAction(
      context,
      privacyActionService.actionShapeOf(next.action),
    )

    return (
      failure ??
      new PrivacyActionEntity({
        id: next.id,
        requestId: next.request_id,
        requestRevision: context.requestRevision,
        action: next.action,
      })
    )
  }
}
