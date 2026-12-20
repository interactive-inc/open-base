import {
  contactCommandSchema,
  type ContactCommand,
  type MarketingEmail,
} from "@open-base/core/external/contact/domain/contact-command"

export type ContactFailure =
  | "contact_revision_conflict"
  | "contact_subject_fixed"
  | "contact_voided"
  | "contact_marketing_record_removed"

type MarketingEvent = NonNullable<MarketingEmail["consent"]>

/** 前の版の同意か拒否を消すか、日を前に戻すか。 */
const regresses = (previous: MarketingEvent | null, next: MarketingEvent | null) =>
  previous !== null && (next === null || next.on < previous.on)

/**
 * 連絡先の版。持ち主と手段の種類は最初の版から変えず、取り消した連絡先には版を足さない。宣伝のメールの同意と拒否は
 * 法令の記録の置き場なので、一度記録したものを消さず、日を前に戻さない。
 */
export class ContactEntity {
  private constructor(readonly snapshot: Readonly<ContactCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: ContactCommand | null,
    input: ContactCommand,
  ): ContactEntity | ContactFailure {
    const next = Object.freeze(contactCommandSchema.parse(input))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "contact_revision_conflict"
    if (previous?.status === "voided") return "contact_voided"
    if (
      previous &&
      (previous.id !== next.id ||
        JSON.stringify(previous.owner) !== JSON.stringify(next.owner) ||
        previous.channel.type !== next.channel.type)
    )
      return "contact_subject_fixed"
    const before = previous?.marketing_email ?? null
    const after = next.marketing_email
    if (
      before &&
      (regresses(before.consent, after?.consent ?? null) ||
        regresses(before.refusal, after?.refusal ?? null))
    )
      return "contact_marketing_record_removed"
    return new ContactEntity(next)
  }
}
