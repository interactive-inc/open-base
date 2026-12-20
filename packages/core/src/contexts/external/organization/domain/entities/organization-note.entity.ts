import {
  organizationNoteCommandSchema,
  type OrganizationNoteCommand,
} from "@open-base/core/external/organization/domain/organization-command"

export type OrganizationNoteFailure =
  | "organization_note_revision_conflict"
  | "organization_note_subject_fixed"
  | "organization_note_retracted"

/** 組織か部署へのメモの版。対象は最初の版から変えず、取り下げたメモには版を足さない。 */
export class OrganizationNoteEntity {
  private constructor(readonly snapshot: Readonly<OrganizationNoteCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: OrganizationNoteCommand | null,
    input: OrganizationNoteCommand,
  ): OrganizationNoteEntity | OrganizationNoteFailure {
    const next = Object.freeze(organizationNoteCommandSchema.parse(input))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "organization_note_revision_conflict"
    if (previous?.status === "retracted") return "organization_note_retracted"
    if (
      previous &&
      (previous.id !== next.id ||
        previous.organization_id !== next.organization_id ||
        previous.department_id !== next.department_id)
    )
      return "organization_note_subject_fixed"
    return new OrganizationNoteEntity(next)
  }
}
