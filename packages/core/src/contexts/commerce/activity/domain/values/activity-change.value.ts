import { z } from "zod"
import { sameJson } from "@open-base/core/lib/utils"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  channel: "call" | "email" | "meeting" | "visit" | "task" | "other"
  status: "planned" | "done" | "cancelled"
  outcome: "connected" | "absent" | "unanswered" | "refused" | null
  owner_employee_id: string | null
  activity_on: string
  starts_at: string | null
  ends_at: string | null
  location: string | null
  references: ReadonlyArray<
    Readonly<{
      type: "person" | "organization" | "opportunity" | "contract" | "employee"
      id: string
    }>
  >
  notes: string
}>

/** 時刻はUTCにそろえ、文字の順を時刻の順にする。 */
const instant = z.iso.datetime({ offset: true }).transform((value) => new Date(value).toISOString())

const schema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    /** メールの件名は1行998字までなので、そのまま入る長さにする。 */
    name: z.string().trim().min(1).max(1000),
    channel: z.enum(["call", "email", "meeting", "visit", "task", "other"]),
    status: z.enum(["planned", "done", "cancelled"]),
    outcome: z.enum(["connected", "absent", "unanswered", "refused"]).nullable(),
    owner_employee_id: z.uuid().lowercase().nullable(),
    activity_on: z.iso.date(),
    starts_at: instant.nullable(),
    ends_at: instant.nullable(),
    location: z.string().trim().min(1).nullable(),
    references: z.array(
      z.strictObject({
        type: z.enum(["person", "organization", "opportunity", "contract", "employee"]),
        id: z.uuid().lowercase(),
      }),
    ),
    notes: z.string(),
  })
  .refine(
    (item) => item.outcome === null || (item.channel === "call" && item.status === "done"),
    "provide an outcome only for a finished call",
  )
  .refine(
    (item) => item.ends_at === null || (item.starts_at !== null && item.starts_at <= item.ends_at),
    "end after the start",
  )
  .refine(
    (item) => item.references.some((reference) => reference.type !== "employee"),
    "refer to at least one record other than an employee",
  )
  .refine(
    (item) =>
      new Set(item.references.map((reference) => `${reference.type}:${reference.id}`)).size ===
      item.references.length,
    "refer to each record once",
  )

/**
 * 利用者が送る活動の全ての項目。相手か用件を必ず一つ以上指し、同席した社員だけの活動は受け付けない。結果は、済みの
 * 電話だけが持つ。
 */
export class ActivityChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly channel
  readonly status
  readonly outcome
  readonly owner_employee_id
  readonly activity_on
  readonly starts_at
  readonly ends_at
  readonly location
  readonly references
  readonly notes

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.channel = value.channel
    this.status = value.status
    this.outcome = value.outcome
    this.owner_employee_id = value.owner_employee_id
    this.activity_on = value.activity_on
    this.starts_at = value.starts_at
    this.ends_at = value.ends_at
    this.location = value.location
    this.references = value.references
    this.notes = value.notes
    Object.freeze(this)
  }

  /** 保存した後の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: ActivityChangeValue) {
    return sameJson(this, other)
  }
}
