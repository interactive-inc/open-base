import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { ContactRepository } from "@open-base/core/external/contact/infrastructure/repositories/contact.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { IsKnownAffiliation } from "@open-base/core/external/affiliation/interface/queries/read-known-affiliation"
import type { ReadDepartmentPeriods } from "@open-base/core/external/organization/interface/queries/read-department-periods"
import type { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import type { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { ContactEntity } from "@open-base/core/external/contact/domain/entities/contact.entity"

type Deps = Readonly<{
  contactsRepository: ContactRepository
  isKnownPerson: IsKnownPerson
  isKnownAffiliation: IsKnownAffiliation
  isKnownOrganization: IsKnownOrganization
  readDepartmentPeriods: ReadDepartmentPeriods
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
    | { type: "address"; country: string | null; postal_code: string | null; lines: string[] }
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
  status: "active" | "voided"
  reason?: string | undefined
  key: string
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
    const loaded = await this.deps.contactsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const contact = ContactEntity.change(latest, omitKeys(props, ["key"]))

    if (contact instanceof ApplicationError) {
      return contact
    }

    if (!latest && !(await this.isKnownOwner(props.owner))) {
      return new NotFoundError("contact_owner_not_found")
    }

    return this.deps.contactsRepository.save(contact, props.key)
  }

  private async isKnownOwner(owner: Props["owner"]) {
    if (owner.type === "person") {
      return this.deps.isKnownPerson.execute({ id: owner.person_id })
    }

    if (owner.type === "affiliation") {
      return this.deps.isKnownAffiliation.execute({ id: owner.affiliation_id })
    }

    if (owner.type === "organization") {
      return this.deps.isKnownOrganization.execute({ id: owner.organization_id })
    }

    const department = await this.deps.readDepartmentPeriods.execute({
      organizationId: owner.organization_id,
      id: owner.department_id,
    })

    return department !== null
  }
}
