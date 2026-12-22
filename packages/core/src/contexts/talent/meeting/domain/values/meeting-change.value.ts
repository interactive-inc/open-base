import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  partner_id: string
  action: "record" | "amend" | "cancel" | "schedule" | "reschedule"
  starts_at: string
  ends_at: string
  notes: string | null
  follow_up: string | null
  reason?: string | undefined
}>

export class MeetingChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly partner_id
  readonly action
  readonly starts_at
  readonly ends_at
  readonly notes
  readonly follow_up
  declare readonly reason?: Props["reason"]

  constructor(props: Props) {
    const value = MeetingChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.partner_id = value.partner_id
    this.action = value.action
    this.starts_at = value.starts_at
    this.ends_at = value.ends_at
    this.notes = value.notes
    this.follow_up = value.follow_up

    if (value.reason !== undefined) {
      this.reason = value.reason
    }

    Object.freeze(this)
  }

  private static readonly label = z.string().trim().min(1).max(200)

  static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().nonnegative().max(2147483646),
      /** 理由。省ける。書いたときは版に残す。 */
      reason: z.string().trim().min(1).max(500).optional(),
      name: MeetingChangeValue.label,
      partner_id: z.uuid().lowercase(),
      action: z.enum(["schedule", "reschedule", "record", "amend", "cancel"]),
      starts_at: z.iso.datetime({ precision: 3 }),
      ends_at: z.iso.datetime({ precision: 3 }),
      notes: z.string().trim().min(1).max(5000).nullable(),
      follow_up: z.iso.date().nullable(),
    })
    .refine(
      (c) =>
        c.starts_at < c.ends_at &&
        (["record", "amend"].includes(c.action) ? !!c.notes : !c.notes && !c.follow_up),
    )
}
