import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { ContactRepository } from "@open-base/core/external/contact/infrastructure/repositories/contact.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toDerivedUuid } from "@open-base/core/lib/crypto/to-derived-uuid"
import { ContactChangeValue } from "@open-base/core/external/contact/domain/values/contact-change.value"
import { ContactEntity } from "@open-base/core/external/contact/domain/entities/contact.entity"

type Deps = Readonly<{
  contactsRepository: ContactRepository
}>

/** 読んでから書くまでに別の要求が同じ連絡先を書いたときに、読み直す回数。 */
const ATTEMPTS = 3

type MarketingEvent = Readonly<{
  on: string
  evidence: {
    kind: "form" | "document" | "email" | "verbal" | "business_card" | "other"
    reference: string | null
  }
}>

type Props = Readonly<{
  owner:
    | { type: "person"; person_id: string }
    | { type: "affiliation"; affiliation_id: string }
    | { type: "organization"; organization_id: string }
    | { type: "department"; organization_id: string; department_id: string }
  channel:
    | { type: "email"; address: string }
    | { type: "phone"; number: string }
    | { type: "fax"; number: string }
    | {
        type: "address"
        country: string | null
        postal_code: string | null
        region: string | null
        city: string | null
        lines: string[]
      }
  purpose: "general" | "work" | "billing" | "shipping"
  marketing_email: { consent: MarketingEvent | null; refusal: MarketingEvent | null } | null
  call_refusal: { on: string; note: string | null } | null
  fax_refusal: { on: string; note: string | null } | null
  undeliverable_on: string | null
  key: string
  /** 持ち主が記録されているか。新しく作るときだけ使う。 */
  isOwnerKnown: boolean
}>

/**
 * 持ち主の連絡先を、手段と宛先で探し、無ければ作る。取り消していない同じ宛先があれば、それより新しい宣伝のメールの同意と
 * 拒否、電話とFAXを断られた記録、メールが届かなかった日だけを足し、足すものが無ければ版を足さない。取り消した連絡先には版を
 * 足せないので、同じ宛先でも新しく作る。識別子を持ち主と宛先から決めるので、同じ登録を何度送っても、同時に送っても、連絡先は一つになる。
 */
export class RegisterContact {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    let failure: ApplicationError = new ConflictError("catalog_write_conflict")

    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const result = await this.attemptRegistration(props)

      if (!(result instanceof ApplicationError) || result.code !== "catalog_write_conflict") {
        return result
      }

      failure = result
    }

    return failure
  }

  private async attemptRegistration(props: Props) {
    const contacts = await this.deps.contactsRepository.readOfOwner(props.owner)
    const destination = ContactChangeValue.destinationOf(props.channel)

    const existing = contacts.find(
      (contact) =>
        contact.version.status === "active" &&
        ContactChangeValue.destinationOf(contact.version.channel) === destination,
    )

    if (existing) {
      const absorbed = existing.absorb(props)

      return absorbed === null
        ? { id: existing.id, revision: existing.revision }
        : this.deps.contactsRepository.save(absorbed, props.key)
    }

    if (!props.isOwnerKnown) {
      return new NotFoundError("contact_owner_not_found")
    }

    const id = await toDerivedUuid(
      ["contact", JSON.stringify(props.owner), destination],
      contacts.map((contact) => contact.id),
    )

    return this.deps.contactsRepository.save(ContactEntity.register(id, props), props.key)
  }
}
