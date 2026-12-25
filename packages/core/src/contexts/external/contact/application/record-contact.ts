import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { ContactRepository } from "@open-base/core/external/contact/infrastructure/repositories/contact.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ContactChangeValue } from "@open-base/core/external/contact/domain/values/contact-change.value"
import { ContactEntity } from "@open-base/core/external/contact/domain/entities/contact.entity"

type Deps = Readonly<{
  contactsRepository: ContactRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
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
        region?: string | null | undefined
        city?: string | null | undefined
        lines: string[]
      }
  purpose: "work" | "general" | "billing" | "shipping"
  valid_from: string | null
  valid_until: string | null
  marketing_email: {
    consent: {
      on: string
      evidence: {
        kind: "other" | "document" | "email" | "form" | "business_card" | "verbal"
        reference: string | null
      }
    } | null
    refusal: {
      on: string
      evidence: {
        kind: "other" | "document" | "email" | "form" | "business_card" | "verbal"
        reference: string | null
      }
    } | null
  } | null
  call_refusal?: { on: string; note: string | null } | null | undefined
  fax_refusal?: { on: string; note: string | null } | null | undefined
  undeliverable_on?: string | null | undefined
  status: "active" | "voided"
  reason?: string | undefined
  key: string
  /** 最初の版で、持ち主が記録されているか。 */
  isOwnerKnown: boolean
  /** 会社の時間帯の今日。メールが届かなかった日の上限に使う。 */
  today: string
}>

/**
 * 連絡先の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。最初の版では持ち主が記録されて
 * いることを確かめる。持ち主は最初の版から変えないので、後の版では確かめ直さない。
 */
export class RecordContact {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new ContactChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      owner: props.owner,
      channel: props.channel,
      purpose: props.purpose,
      valid_from: props.valid_from,
      valid_until: props.valid_until,
      marketing_email: props.marketing_email,
      call_refusal: props.call_refusal,
      fax_refusal: props.fax_refusal,
      undeliverable_on: props.undeliverable_on,
      status: props.status,
      reason: props.reason,
    })

    const loaded = await this.deps.contactsRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isRecordOf(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const contact = loaded.latest
      ? loaded.latest.change(command, props.today)
      : ContactEntity.open(command, props.today)

    if (contact instanceof ApplicationError) {
      return contact
    }

    if (!loaded.latest && !props.isOwnerKnown) {
      return new NotFoundError("contact_owner_not_found")
    }

    return this.deps.contactsRepository.save(contact, props.key)
  }
}
