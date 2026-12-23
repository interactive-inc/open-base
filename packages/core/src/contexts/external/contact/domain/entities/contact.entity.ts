import { ConflictError } from "@open-base/core/lib/errors"
import type { ContactChangeValue } from "@open-base/core/external/contact/domain/values/contact-change.value"

type Props = Readonly<{ version: ContactChangeValue }>

/**
 * 連絡先の版。持ち主と手段の種類は最初の版から変えず、取り消した連絡先には版を足さない。宣伝のメールの同意と拒否は
 * 法令の記録の置き場なので、一度記録したものを消さず、日を前に戻さない。
 */
export class ContactEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: ContactChangeValue) {
    if (command.expected_revision !== 0) {
      return new ConflictError("contact_revision_conflict")
    }

    return new ContactEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: ContactChangeValue) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("contact_revision_conflict")
    }

    if (this.version.status === "voided") {
      return new ConflictError("contact_voided")
    }

    if (
      command.id !== this.id ||
      JSON.stringify(command.owner) !== JSON.stringify(this.version.owner) ||
      command.channel.type !== this.version.channel.type
    ) {
      return new ConflictError("contact_subject_fixed")
    }

    if (this.removesMarketingRecord(command)) {
      return new ConflictError("contact_marketing_record_removed")
    }

    return new ContactEntity({ version: command })
  }

  /** この版が持つ宣伝のメールの同意か拒否を、次の版が消すか、日を前に戻すか。 */
  private removesMarketingRecord(next: ContactChangeValue) {
    const consent = this.version.marketing_email?.consent
    const refusal = this.version.marketing_email?.refusal

    return (
      (consent &&
        !(next.marketing_email?.consent && next.marketing_email.consent.on >= consent.on)) ||
      (refusal && !(next.marketing_email?.refusal && next.marketing_email.refusal.on >= refusal.on))
    )
  }
}
