import { ConflictError } from "@open-base/core/lib/errors"
import { ContactChangeValue } from "@open-base/core/external/contact/domain/values/contact-change.value"

type Props = Readonly<{ version: ContactChangeValue }>

/** 登録で受ける連絡先。 */
type Registration = Pick<
  ContactChangeValue,
  "owner" | "channel" | "purpose" | "marketing_email" | "call_refusal"
>

/**
 * 連絡先の版。持ち主と手段の種類は最初の版から変えず、取り消した連絡先には版を足さない。宣伝のメールの同意と拒否、電話を
 * 断られた記録は法令の記録の置き場なので、一度記録したものを消さず、日を前に戻さない。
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

  /** 登録で新しく作る最初の版。有効で、いつからいつまで使えるかは確かめていない。 */
  static register(id: string, registration: Registration) {
    return new ContactEntity({
      version: new ContactChangeValue({
        id,
        expected_revision: 0,
        owner: registration.owner,
        channel: registration.channel,
        purpose: registration.purpose,
        valid_from: null,
        valid_until: null,
        marketing_email: registration.marketing_email,
        call_refusal: registration.call_refusal,
        status: "active",
      }),
    })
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

    if (this.removesCallRefusal(command)) {
      return new ConflictError("contact_call_refusal_removed")
    }

    return new ContactEntity({ version: command })
  }

  /**
   * 登録を受け、新しい同意と拒否と、電話を断られた記録だけを足した次の版。用途や有効期間は変えない。足すものが無ければ
   * null を返し、版を足さない。
   */
  absorb(registration: Registration) {
    const command = this.version.absorb(registration)

    return command === null ? null : new ContactEntity({ version: command })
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

  /** この版が持つ電話を断られた記録を、次の版が消すか、日を前に戻すか。 */
  private removesCallRefusal(next: ContactChangeValue) {
    const refusal = this.version.call_refusal

    return refusal !== null && !(next.call_refusal && next.call_refusal.on >= refusal.on)
  }
}
