import { ConflictError } from "@open-base/core/lib/errors"
import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

const schema = z.strictObject({
  id,
  expected_revision: revision,
  person_id: id,
  body: z.string().trim().min(1).max(10000),
  status: z.enum(["active", "retracted"]),
  reason,
})

type Version = Readonly<{
  id: string
  expected_revision: number
  person_id: string
  body: string
  status: "active" | "retracted"
  reason?: string | undefined
}>

type Props = Readonly<{
  id: string
  baseRevision: number
  personId: string
  body: string
  status: "active" | "retracted"
  reason: string | undefined
}>

/** 人物へのメモの版。人物は最初の版から変えず、取り下げたメモには版を足さない。 */
export class PersonNoteEntity {
  readonly id
  readonly baseRevision
  readonly personId
  readonly body
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.personId = props.personId
    this.body = props.body
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(previous: Version | null, input: Version): PersonNoteEntity | ConflictError {
    const next = Object.freeze(schema.parse(input))

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("person_note_revision_conflict")
    }

    if (previous?.status === "retracted") {
      return new ConflictError("person_note_retracted")
    }

    if (previous && (previous.id !== next.id || previous.person_id !== next.person_id)) {
      return new ConflictError("person_note_subject_fixed")
    }

    return new PersonNoteEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      personId: next.person_id,
      body: next.body,
      status: next.status,
      reason: next.reason,
    })
  }
}
