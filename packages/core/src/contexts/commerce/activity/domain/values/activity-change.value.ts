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
      type:
        | "person"
        | "organization"
        | "lead"
        | "opportunity"
        | "contract"
        | "campaign"
        | "employee"
      id: string
    }>
  >
  notes: string
}>

/** 会社の従業員のIDの形に合わせる。UUIDとは限らない。 */
const employeeId = z.string().regex(/^\S{1,128}$/)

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
    owner_employee_id: employeeId.nullable(),
    activity_on: z.iso.date(),
    starts_at: instant.nullable(),
    ends_at: instant.nullable(),
    location: z.string().trim().min(1).nullable(),
    references: z.array(
      z.discriminatedUnion("type", [
        z.strictObject({
          type: z.enum(["person", "organization", "lead", "opportunity", "contract", "campaign"]),
          id: z.uuid().lowercase(),
        }),
        z.strictObject({ type: z.literal("employee"), id: employeeId }),
      ]),
    ),
    notes: z.string(),
  })
  .refine((activity) => ActivityChangeValue.isConsistent(activity), "inconsistent activity")

/**
 * 利用者が送る活動の全ての項目。相手か用件を必ず一つ以上指し、同席した従業員だけの活動は受け付けない。結果は、済みの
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

  /** 前の形が指しておらず、新しく指す商談の識別子。 */
  opportunitiesAddedTo(previous: ActivityChangeValue | null) {
    const isOpportunity = (reference: Props["references"][number]) =>
      reference.type === "opportunity"

    const before = previous?.references.filter(isOpportunity).map((reference) => reference.id) ?? []

    return this.references
      .filter(isOpportunity)
      .map((reference) => reference.id)
      .filter((id) => !before.includes(id))
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: ActivityChangeValue) {
    return sameJson(this, other)
  }

  /** 結果は済みの電話だけが持ち、終わりは開始の後にあり、従業員のほかに一つ以上を、同じ記録は一度だけ指すか。 */
  static isConsistent(
    this: void,
    activity: Pick<
      Props,
      "channel" | "status" | "outcome" | "starts_at" | "ends_at" | "references"
    >,
  ) {
    return (
      (activity.outcome === null || (activity.channel === "call" && activity.status === "done")) &&
      (activity.ends_at === null ||
        (activity.starts_at !== null &&
          Date.parse(activity.starts_at) <= Date.parse(activity.ends_at))) &&
      activity.references.some((reference) => reference.type !== "employee") &&
      new Set(activity.references.map((reference) => `${reference.type}:${reference.id}`)).size ===
        activity.references.length
    )
  }
}
