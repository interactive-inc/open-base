import { ConflictError } from "@open-base/core/lib/errors"
import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

const schema = z.strictObject({
  id,
  expected_revision: revision,
  organization_id: id,
  department_id: id.nullable(),
  body: z.string().trim().min(1).max(10000),
  status: z.enum(["active", "retracted"]),
  reason,
})

type Version = Readonly<{
  id: string
  expected_revision: number
  organization_id: string
  department_id: string | null
  body: string
  status: "active" | "retracted"
  reason?: string | undefined
}>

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

  static change(previous: Version | null, input: Version): OrganizationNoteEntity | ConflictError {
    const next = Object.freeze(schema.parse(input))

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("organization_note_revision_conflict")
    }

    if (previous?.status === "retracted") {
      return new ConflictError("organization_note_retracted")
    }

    if (
      previous &&
      (previous.id !== next.id ||
        previous.organization_id !== next.organization_id ||
        previous.department_id !== next.department_id)
    ) {
      return new ConflictError("organization_note_subject_fixed")
    }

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
