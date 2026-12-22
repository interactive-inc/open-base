import { ConflictError } from "@open-base/core/lib/errors"
import {
  ContactChangeValue,
  type MarketingEmail,
} from "@open-base/core/external/contact/domain/values/contact-change.value"

type MarketingEvent = NonNullable<MarketingEmail["consent"]>

/** 前の版の同意か拒否を消すか、日を前に戻すか。 */
const regresses = (previous: MarketingEvent | null, next: MarketingEvent | null) =>
  previous !== null && (next === null || next.on < previous.on)

type Props = Readonly<{
  id: string
  baseRevision: number
  owner:
    | { type: "person"; person_id: string }
    | { type: "affiliation"; affiliation_id: string }
    | { type: "organization"; organization_id: string }
    | { type: "department"; organization_id: string; department_id: string }
  channel:
    | { type: "email"; address: string }
    | { type: "phone"; number: string }
    | { type: "address"; country: string | null; postal_code: string | null; lines: string[] }
  purpose: "general" | "work" | "billing" | "shipping"
  validFrom: string | null
  validUntil: string | null
  marketingEmail: {
    consent: {
      on: string
      evidence: {
        kind: "document" | "other" | "business_card" | "email" | "form" | "verbal"
        reference: string | null
      }
    } | null
    refusal: {
      on: string
      evidence: {
        kind: "document" | "other" | "business_card" | "email" | "form" | "verbal"
        reference: string | null
      }
    } | null
  } | null
  status: "active" | "voided"
  reason: string | undefined
}>

/**
 * 連絡先の版。持ち主と手段の種類は最初の版から変えず、取り消した連絡先には版を足さない。宣伝のメールの同意と拒否は
 * 法令の記録の置き場なので、一度記録したものを消さず、日を前に戻さない。
 */
export class ContactEntity {
  readonly id
  readonly baseRevision
  readonly owner
  readonly channel
  readonly purpose
  readonly validFrom
  readonly validUntil
  readonly marketingEmail
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.owner = props.owner
    this.channel = props.channel
    this.purpose = props.purpose
    this.validFrom = props.validFrom
    this.validUntil = props.validUntil
    this.marketingEmail = props.marketingEmail
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: ContactChangeValue | null,
    input: ContactChangeValue,
  ): ContactEntity | ConflictError {
    const next = new ContactChangeValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("contact_revision_conflict")
    }

    if (previous?.status === "voided") {
      return new ConflictError("contact_voided")
    }

    if (
      previous &&
      (previous.id !== next.id ||
        JSON.stringify(previous.owner) !== JSON.stringify(next.owner) ||
        previous.channel.type !== next.channel.type)
    ) {
      return new ConflictError("contact_subject_fixed")
    }

    const before = previous?.marketing_email ?? null
    const after = next.marketing_email

    if (
      before &&
      (regresses(before.consent, after?.consent ?? null) ||
        regresses(before.refusal, after?.refusal ?? null))
    ) {
      return new ConflictError("contact_marketing_record_removed")
    }

    return new ContactEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      owner: next.owner,
      channel: next.channel,
      purpose: next.purpose,
      validFrom: next.valid_from,
      validUntil: next.valid_until,
      marketingEmail: next.marketing_email,
      status: next.status,
      reason: next.reason,
    })
  }
}
