import type { ApplicationError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { PrivacyActionValue } from "@open-base/core/compliance/privacy/domain/values/privacy-action.value"
import type { PrivacyRequestEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-request.entity"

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
      counts?: { erased: number; retained: number; retained_until: string | null } | undefined
      target:
        | { type: "employee"; employee_id: string; template_code: string }
        | {
            type: "inquiry"
            inquiry_id: string
            basis: "retention_expired" | "individual_number" | "requester_request"
          }
        | {
            type: "health"
            employee_id: string
            preservation: "clear" | "held"
            preservation_reference: string
            application_number: number | null
          }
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
  action: PrivacyRemedy
}>

/**
 * 請求に応じて行ったことの一件。追記だけで版を足さない。開示は書き出した記録の識別子と版、訂正は所有する業務で訂正した
 * 版、利用の停止は止めた範囲、消去は引き渡した先と結果を持ち、記録の中身は写さない。
 */
export class PrivacyActionEntity {
  readonly id
  readonly requestId
  readonly action

  private constructor(props: Props) {
    this.id = props.id
    this.requestId = props.requestId
    this.action = props.action
    Object.freeze(this)
  }

  /** 請求に応じた対応を記録する。`isVerified` は、請求の本人確認を済ませているか。 */
  static record(
    command: PrivacyActionValue,
    context: Readonly<{ request: PrivacyRequestEntity; isVerified: boolean }>,
  ): PrivacyActionEntity | ApplicationError {
    const action = PrivacyActionEntity.from(command)

    return context.request.checkAction(action.shape, context.isVerified) ?? action
  }

  /** 送られた内容のとおりの記録。保存した記録を読み戻すときにも使う。 */
  static from(command: PrivacyActionValue) {
    return new PrivacyActionEntity({
      id: command.id,
      requestId: command.request_id,
      action: command.action,
    })
  }

  /** 請求の種類に合う対応かの判断に使う形。 */
  private get shape() {
    switch (this.action.kind) {
      case "suspension":
        return { kind: this.action.kind, scope: this.action.scope }
      case "disclosure":
        return {
          kind: this.action.kind,
          sources: this.action.references.map((reference) => reference.source),
        }
      default:
        return { kind: this.action.kind }
    }
  }

  /** 同じ冪等キーで送られた内容が、この記録と同じか。 */
  isSameAs(command: PrivacyActionValue) {
    return sameJson(this, PrivacyActionEntity.from(command))
  }
}
