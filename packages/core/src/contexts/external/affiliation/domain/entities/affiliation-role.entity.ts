import {
  affiliationRoleCommandSchema,
  type AffiliationRoleCommand,
} from "@open-base/core/external/affiliation/domain/affiliation-command"

export type AffiliationRoleFailure =
  | "affiliation_role_revision_conflict"
  | "affiliation_role_subject_fixed"
  | "affiliation_role_retracted"
  | "affiliation_role_checked_in_future"

/**
 * 所属に付けた決裁の流れでの役割の版。所属と役割は最初の版から変えず、取り下げた役割には版を足さない。確かめた日は
 * 記録する日より後にしない。
 */
export class AffiliationRoleEntity {
  private constructor(readonly snapshot: Readonly<AffiliationRoleCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: AffiliationRoleCommand | null,
    input: AffiliationRoleCommand,
    today: string,
  ): AffiliationRoleEntity | AffiliationRoleFailure {
    const next = Object.freeze(affiliationRoleCommandSchema.parse(input))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "affiliation_role_revision_conflict"
    if (previous?.status === "retracted") return "affiliation_role_retracted"
    if (
      previous &&
      (previous.id !== next.id ||
        previous.affiliation_id !== next.affiliation_id ||
        previous.role !== next.role)
    )
      return "affiliation_role_subject_fixed"
    if (next.checked_on > today) return "affiliation_role_checked_in_future"
    return new AffiliationRoleEntity(next)
  }
}
