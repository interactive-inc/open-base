import { ConflictError } from "@open-base/core/lib/errors"
import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

const schema = z.strictObject({
  id,
  expected_revision: revision,
  affiliation_id: id,
  body: z.string().trim().min(1).max(10000),
  status: z.enum(["active", "retracted"]),
  reason,
})

type Version = Readonly<{
  id: string
  expected_revision: number
  affiliation_id: string
  body: string
  status: "active" | "retracted"
  reason?: string | undefined
}>

type Props = Readonly<{
  id: string
  baseRevision: number
  affiliationId: string
  body: string
  status: "active" | "retracted"
  reason: string | undefined
}>

/** 所属へのメモの版。所属は最初の版から変えず、取り下げたメモには版を足さない。 */
export class AffiliationNoteEntity {
  readonly id
  readonly baseRevision
  readonly affiliationId
  readonly body
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.affiliationId = props.affiliationId
    this.body = props.body
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(previous: Version | null, input: Version): AffiliationNoteEntity | ConflictError {
    const next = Object.freeze(schema.parse(input))

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("affiliation_note_revision_conflict")
    }

    if (previous?.status === "retracted") {
      return new ConflictError("affiliation_note_retracted")
    }

    if (previous && (previous.id !== next.id || previous.affiliation_id !== next.affiliation_id)) {
      return new ConflictError("affiliation_note_subject_fixed")
    }

    return new AffiliationNoteEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      affiliationId: next.affiliation_id,
      body: next.body,
      status: next.status,
      reason: next.reason,
    })
  }
}
