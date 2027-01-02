import { hasTwelveDigits, sameJson } from "@open-base/core/lib/utils"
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

const label = z.string().trim().min(1).max(200)

const schema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().nonnegative().max(2147483646),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(500).optional(),
    name: label,
    partner_id: z.string().regex(/^\S{1,128}$/),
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
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.partner_id = value.partner_id
    this.action = value.action
    this.starts_at = value.starts_at
    this.ends_at = value.ends_at
    this.notes = value.notes
    this.follow_up = value.follow_up
    this.reason = value.reason

    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: MeetingChangeValue) {
    return sameJson(this, other)
  }

  /** この変更で面談がどの状態になるか。 */
  get status() {
    if (this.action === "cancel") {
      return "cancelled"
    }

    return this.action === "record" || this.action === "amend" ? "recorded" : "scheduled"
  }

  /** 保存する自由記述を検査する。過去の版は読み出して訂正・消去できるよう、復元時には適用しない。 */
  static acceptsText(this: void, props: Props) {
    return !hasTwelveDigits(props.name, props.notes, props.reason)
  }
}
