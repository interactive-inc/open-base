import { ConflictError } from "@open-base/core/lib/errors"
import { ContactChangeValue } from "@open-base/core/external/contact/domain/values/contact-change.value"

type Props = Readonly<{ version: ContactChangeValue }>

/** 登録で受ける連絡先。 */
type Registration = Pick<
  ContactChangeValue,
  | "owner"
  | "channel"
  | "purpose"
  | "marketing_email"
  | "call_refusal"
  | "fax_refusal"
  | "undeliverable_on"
>

/** 日付のある記録。 */
type Dated = Readonly<{ on: string }>

/**
 * 連絡先の版。持ち主と手段の種類は最初の版から変えず、取り消した連絡先には版を足さない。宣伝のメールの同意と拒否、電話と
 * FAXを断られた記録は法令の記録の置き場なので、一度記録したものを消さず、日を前に戻さない。メールが届かなかった日は、記録
 * する日より後にしない。
 */
export class ContactEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: ContactChangeValue, today: string) {
    if (command.expected_revision !== 0) {
      return new ConflictError("contact_revision_conflict")
    }

    if (command.undeliverable_on && command.undeliverable_on > today) {
      return new ConflictError("contact_undeliverable_in_future")
    }

    return new ContactEntity({ version: command.carriedFrom(null) })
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
        fax_refusal: registration.fax_refusal,
        undeliverable_on: registration.undeliverable_on ?? null,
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
  change(command: ContactChangeValue, today: string) {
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

    // 同意・拒否を受けた宛先はその記録に残す。新しいアドレスには別の連絡先を作る。
    if (
      (this.version.marketing_email?.consent || this.version.marketing_email?.refusal) &&
      ContactChangeValue.destinationOf(this.version.channel) !==
        ContactChangeValue.destinationOf(command.channel)
    ) {
      return new ConflictError("contact_marketing_address_fixed")
    }

    if (
      !this.isKept(this.version.marketing_email?.consent, command.marketing_email?.consent) ||
      !this.isKept(this.version.marketing_email?.refusal, command.marketing_email?.refusal)
    ) {
      return new ConflictError("contact_marketing_record_removed")
    }

    if (!this.isKept(this.version.call_refusal, command.call_refusal)) {
      return new ConflictError("contact_call_refusal_removed")
    }

    if (!this.isKept(this.version.fax_refusal, command.fax_refusal)) {
      return new ConflictError("contact_fax_refusal_removed")
    }

    if (command.undeliverable_on && command.undeliverable_on > today) {
      return new ConflictError("contact_undeliverable_in_future")
    }

    return new ContactEntity({ version: command.carriedFrom(this.version) })
  }

  /** この版を足した依頼の再送か。省いた、メールが届かなかった日は、この版が引き継いだ日と比べる。 */
  isRecordOf(command: ContactChangeValue) {
    return this.version.equals(command.carriedFrom(this.version))
  }

  /**
   * 登録を受け、新しい同意と拒否、電話とFAXを断られた記録、メールが届かなかった日だけを足した次の版。用途や有効期間は変え
   * ない。足すものが無ければ null を返し、版を足さない。
   */
  absorb(registration: Registration) {
    const command = this.version.absorb(registration)

    return command === null ? null : new ContactEntity({ version: command })
  }

  /** 日付のある記録を、次の版が同じ日かそれより後の日で持つか。元の記録が無ければ真。 */
  private isKept(recorded: Dated | null | undefined, next: Dated | null | undefined) {
    return !recorded || Boolean(next && next.on >= recorded.on)
  }
}
