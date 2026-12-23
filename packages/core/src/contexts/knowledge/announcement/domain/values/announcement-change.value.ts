import { z } from "zod"
import { sameJson } from "@open-base/core/lib/utils"

type Props = Readonly<{
  id: string
  expected_revision: number
  title: string
  body: string
  /**
   * 告知の対象。全員、主務の組織、従業員の指定のどれか。誰が当たるかは掲載した日に Company の
   * 在籍と所属で決め、版に固定する。
   */
  audience:
    | { type: "all" }
    | { type: "organization_units"; organization_unit_ids: string[] }
    | { type: "employees"; employee_ids: string[] }
  ends_on: string
  requires_acknowledgment: boolean
  change: { type: "drafted" | "revised" | "published" | "amended" | "withdrawn" }
  reason?: string | undefined
}>

/**
 * 告知の一つの版。下書き（drafted）、下書きの訂正（revised）、掲載（published）、掲載した後の訂正
 * （amended）、取り下げ（withdrawn）を `change` で区別する。掲載の開始日はサーバーが掲載した日に決める。
 */
export class AnnouncementChangeValue {
  private static readonly id = z.uuid().lowercase()

  private static readonly schema = z.strictObject({
    id: AnnouncementChangeValue.id,
    expected_revision: z.number().int().min(0).max(2147483646),
    /** 通知の題名にもなるため、改行などの制御文字を含めない。 */
    title: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .regex(/^\P{Cc}+$/u, "control characters are not allowed"),
    body: z.string().trim().min(1).max(10000),
    audience: z.discriminatedUnion("type", [
      z.strictObject({ type: z.literal("all") }),
      z.strictObject({
        type: z.literal("organization_units"),
        organization_unit_ids: z
          .array(AnnouncementChangeValue.id)
          .min(1)
          .max(20)
          .refine((ids) => new Set(ids).size === ids.length, "duplicate unit"),
      }),
      z.strictObject({
        type: z.literal("employees"),
        employee_ids: z
          .array(AnnouncementChangeValue.id)
          .min(1)
          .max(200)
          .refine((ids) => new Set(ids).size === ids.length, "duplicate employee"),
      }),
    ]),
    ends_on: z.iso.date().refine((value) => value >= "1900-01-01", "date out of range"),
    requires_acknowledgment: z.boolean(),
    change: z.strictObject({
      type: z.enum(["drafted", "revised", "published", "amended", "withdrawn"]),
    }),
    /** 変えた理由。告知は危険度が低いので省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(1000).optional(),
  })

  readonly id
  readonly expected_revision
  readonly title
  readonly body
  readonly audience
  readonly ends_on
  readonly requires_acknowledgment
  readonly change
  declare readonly reason?: Props["reason"]

  constructor(props: Props) {
    const value = AnnouncementChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.title = value.title
    this.body = value.body
    this.audience = value.audience
    this.ends_on = value.ends_on
    this.requires_acknowledgment = value.requires_acknowledgment
    this.change = value.change

    if (value.reason !== undefined) {
      this.reason = value.reason
    }

    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 対象と確認の要否が同じか。掲載した後は、これらを変えられない。 */
  hasSameReach(other: AnnouncementChangeValue) {
    return (
      sameJson(this.audience, other.audience) &&
      this.requires_acknowledgment === other.requires_acknowledgment
    )
  }

  /** 題名と本文が同じか。どちらかを変えた訂正の版だけが、確認を取り直す。 */
  hasSameText(other: AnnouncementChangeValue) {
    return this.title === other.title && this.body === other.body
  }

  /** 題名、本文、対象、終了日、確認の要否が同じか。取り下げの版は、これらを変えられない。 */
  hasSameContent(other: AnnouncementChangeValue) {
    return this.hasSameReach(other) && this.hasSameText(other) && this.ends_on === other.ends_on
  }
}
