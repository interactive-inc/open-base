import {
  organizationCommandSchema,
  type OrganizationCommand,
} from "@open-base/core/external/organization/domain/organization-command"

export type OrganizationFailure =
  | "organization_revision_conflict"
  | "invalid_organization_transition"

/** 社外の組織の版。版は一つずつ足し、識別子は変えない。名称や法人番号の一致で別の組織と統合しない。 */
export class OrganizationEntity {
  private constructor(readonly snapshot: Readonly<OrganizationCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: OrganizationCommand | null,
    input: OrganizationCommand,
  ): OrganizationEntity | OrganizationFailure {
    const next = Object.freeze(organizationCommandSchema.parse(input))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "organization_revision_conflict"
    if (previous && previous.id !== next.id) return "invalid_organization_transition"
    return new OrganizationEntity(next)
  }

  /** 別の組織と重ならないかを確かめる法人番号。前の版と同じなら確かめ直さない。 */
  claimedCorporateNumber(previous: OrganizationCommand | null) {
    const value = this.snapshot.corporate_number
    return value !== null && value !== previous?.corporate_number ? value : null
  }
}
