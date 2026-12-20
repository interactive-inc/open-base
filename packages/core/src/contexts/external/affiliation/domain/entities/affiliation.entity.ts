import {
  affiliationCommandSchema,
  type AffiliationCommand,
} from "@open-base/core/external/affiliation/domain/affiliation-command"

export type AffiliationFailure =
  | "affiliation_revision_conflict"
  | "affiliation_subject_fixed"
  | "affiliation_voided"

/**
 * 所属の版。人物、組織、部署は最初の版から変えない。異動は次の所属を足し、この所属の終了日と終わり方で記録する
 * ので、人物と組織の版は増えない。取り消した所属には版を足さない。
 */
export class AffiliationEntity {
  private constructor(readonly snapshot: Readonly<AffiliationCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: AffiliationCommand | null,
    input: AffiliationCommand,
  ): AffiliationEntity | AffiliationFailure {
    const next = Object.freeze(affiliationCommandSchema.parse(input))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "affiliation_revision_conflict"
    if (previous?.status === "voided") return "affiliation_voided"
    if (
      previous &&
      (previous.id !== next.id ||
        previous.person_id !== next.person_id ||
        previous.organization_id !== next.organization_id ||
        previous.department_id !== next.department_id)
    )
      return "affiliation_subject_fixed"
    return new AffiliationEntity(next)
  }
}
