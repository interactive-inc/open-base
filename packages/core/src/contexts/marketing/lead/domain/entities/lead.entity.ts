import { ConflictError } from "@open-base/core/lib/errors"
import type { LeadChangeValue } from "@open-base/core/marketing/lead/domain/values/lead-change.value"

type Props = Readonly<{ version: LeadChangeValue }>

/**
 * リードの版。対象外にした相手が後で問い合わせてくることがあるので、状態はどの向きにも直せる。電話を断られた記録と、宣伝の
 * メールの同意と拒否は、もう一度声を掛けてしまうことを防ぐために、一度記録したものを消さず、日を前に戻さない。
 */
export class LeadEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: LeadChangeValue) {
    if (command.expected_revision !== 0) {
      return new ConflictError("lead_revision_conflict")
    }

    return new LeadEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 残した方を指す、重複のリードか。 */
  get isDuplicate() {
    return this.version.excluded_reason === "duplicate"
  }

  /** 断られた記録か、宣伝のメールの同意の証拠を持つか。持つリードは消さない。 */
  get isRetained() {
    return (
      this.version.excluded_reason === "refused" ||
      this.version.call_refusal !== null ||
      Boolean(this.version.marketing_email?.consent ?? this.version.marketing_email?.refusal)
    )
  }

  /** 次の版。 */
  change(command: LeadChangeValue) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("lead_revision_conflict")
    }

    if (this.removesCallRefusal(command)) {
      return new ConflictError("lead_call_refusal_removed")
    }

    if (this.removesMarketingRecord(command)) {
      return new ConflictError("lead_marketing_record_removed")
    }

    return new LeadEntity({ version: command })
  }

  /** この版が持つ電話を断られた記録を、次の版が消すか、日を前に戻すか。 */
  private removesCallRefusal(next: LeadChangeValue) {
    const refusal = this.version.call_refusal

    return refusal !== null && !(next.call_refusal && next.call_refusal.on >= refusal.on)
  }

  /** この版が持つ宣伝のメールの同意か拒否を、次の版が消すか、日を前に戻すか。 */
  private removesMarketingRecord(next: LeadChangeValue) {
    const consent = this.version.marketing_email?.consent
    const refusal = this.version.marketing_email?.refusal

    return (
      (consent &&
        !(next.marketing_email?.consent && next.marketing_email.consent.on >= consent.on)) ||
      (refusal && !(next.marketing_email?.refusal && next.marketing_email.refusal.on >= refusal.on))
    )
  }
}
