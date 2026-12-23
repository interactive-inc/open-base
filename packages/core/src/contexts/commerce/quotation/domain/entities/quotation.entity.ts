import { ConflictError } from "@open-base/core/lib/errors"
import type { QuotationChangeValue } from "@open-base/core/commerce/quotation/domain/values/quotation-change.value"

type Props = Readonly<{ version: QuotationChangeValue }>

/**
 * 見積の版。下書きから始め、提出と取り下げでは条件を変えない。商談と取引先は最初の版から変えず、取り下げた見積には
 * 版を足さない。
 */
export class QuotationEntity {
  /** 承認に回す本文の長さの上限。 */
  private static readonly MAX_PAYLOAD_LENGTH = 10000

  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の下書き。 */
  static open(command: QuotationChangeValue) {
    if (command.expected_revision !== 0 || command.status !== "draft") {
      return new ConflictError("invalid_quotation_transition")
    }

    return new QuotationEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 提出した版を承認に回す本文。提出した版でなければ無い。 */
  get approvalPayload() {
    if (this.version.status !== "submitted") {
      return null
    }

    return {
      quotation_id: this.id,
      quotation_revision: this.revision,
      quotation_terms: this.version.termsJson,
      currency: this.version.currency,
      total_minor: this.version.total_minor,
    }
  }

  /** 次の版。 */
  change(command: QuotationChangeValue) {
    if (
      command.id !== this.id ||
      command.expected_revision !== this.revision ||
      command.opportunity_id !== this.version.opportunity_id ||
      command.customer_id !== this.version.customer_id ||
      !this.accepts(command)
    ) {
      return new ConflictError("invalid_quotation_transition")
    }

    const next = new QuotationEntity({ version: command })

    if (JSON.stringify(next.approvalPayload).length > QuotationEntity.MAX_PAYLOAD_LENGTH) {
      return new ConflictError("invalid_quotation_transition")
    }

    return next
  }

  /** 状態を進められる版か。提出は下書きからだけで、提出と取り下げは直前の版と同じ条件に限る。 */
  private accepts(command: QuotationChangeValue) {
    if (this.version.status === "withdrawn") {
      return false
    }

    if (command.status === "submitted" && this.version.status !== "draft") {
      return false
    }

    return command.status === "draft" || command.termsJson === this.version.termsJson
  }
}
