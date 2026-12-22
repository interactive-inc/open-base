import {
  OrganizationChangeValue,
  type OrganizationNoteCommand,
} from "@open-base/core/external/organization/domain/values/organization-change.value"

export type OrganizationNoteFailure =
  | "organization_note_revision_conflict"
  | "organization_note_subject_fixed"
  | "organization_note_retracted"

type Props = Readonly<{
  id: string
  baseRevision: number
  organizationId: string
  departmentId: string | null
  body: string
  status: "active" | "retracted"
  reason: string | undefined
}>

/** 組織か部署へのメモの版。対象は最初の版から変えず、取り下げたメモには版を足さない。 */
export class OrganizationNoteEntity {
  readonly id
  readonly baseRevision
  readonly organizationId
  readonly departmentId
  readonly body
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.organizationId = props.organizationId
    this.departmentId = props.departmentId
    this.body = props.body
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: OrganizationNoteCommand | null,
    input: OrganizationNoteCommand,
  ): OrganizationNoteEntity | OrganizationNoteFailure {
    const next = Object.freeze(OrganizationChangeValue.organizationNoteCommandSchema.parse(input))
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
    return new OrganizationNoteEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      organizationId: next.organization_id,
      departmentId: next.department_id,
      body: next.body,
      status: next.status,
      reason: next.reason,
    })
  }
}
