import { z } from "zod"

export type AnnouncementAudience = z.infer<
  typeof AnnouncementChangeValue.announcementAudienceSchema
>
export type AnnouncementRecipient = z.infer<
  typeof AnnouncementChangeValue.announcementRecipientSchema
>

type Props = Readonly<{
  id: string
  expected_revision: number
  title: string
  body: string
  audience:
    | { type: "all" }
    | { type: "organization_units"; organization_unit_ids: string[] }
    | { type: "employees"; employee_ids: string[] }
  ends_on: string
  requires_acknowledgment: boolean
  change: { type: "drafted" | "revised" | "published" | "amended" | "withdrawn" }
  reason?: string | undefined
}>

export class AnnouncementChangeValue {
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

  private static readonly id = z.uuid().lowercase()

  private static readonly date = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")

  /** 通知の題名にもなるため、改行などの制御文字を含めない。 */
  private static readonly title = z
    .string()
    .trim()
    .min(1)
    .max(200)
    .regex(/^\P{Cc}+$/u, "control characters are not allowed")

  private static readonly unique = (ids: readonly string[]) => new Set(ids).size === ids.length

  /** 一つの告知の対象者を一度に固定する上限。通知と確認の記録を一つのバッチで扱える数に抑える。 */
  static readonly MAX_ANNOUNCEMENT_RECIPIENTS = 1000

  /**
   * 告知の対象。全員、主務の組織、従業員の指定のどれか。誰が当たるかは掲載した日に Company の
   * 在籍と所属で決め、版に固定する。
   */
  static readonly announcementAudienceSchema = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("all") }),
    z.strictObject({
      type: z.literal("organization_units"),
      organization_unit_ids: z
        .array(AnnouncementChangeValue.id)
        .min(1)
        .max(20)
        .refine(AnnouncementChangeValue.unique, "duplicate unit"),
    }),
    z.strictObject({
      type: z.literal("employees"),
      employee_ids: z
        .array(AnnouncementChangeValue.id)
        .min(1)
        .max(200)
        .refine(AnnouncementChangeValue.unique, "duplicate employee"),
    }),
  ])

  /**
   * 告知の一つの版。下書き（drafted）、下書きの訂正（revised）、掲載（published）、掲載した後の訂正
   * （amended）、取り下げ（withdrawn）を `change` で区別する。掲載の開始日はサーバーが掲載した日に決める。
   */
  static readonly schema = z.strictObject({
    id: AnnouncementChangeValue.id,
    expected_revision: z.number().int().min(0).max(2147483646),
    title: AnnouncementChangeValue.title,
    body: z.string().trim().min(1).max(10000),
    audience: AnnouncementChangeValue.announcementAudienceSchema,
    ends_on: AnnouncementChangeValue.date,
    requires_acknowledgment: z.boolean(),
    change: z.strictObject({
      type: z.enum(["drafted", "revised", "published", "amended", "withdrawn"]),
    }),
    /** 変えた理由。告知は危険度が低いので省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(1000).optional(),
  })

  /** 掲載した日に固定した対象者。アカウントの無い従業員も対象者に入り、通知だけが届かない。 */
  static readonly announcementRecipientSchema = z.strictObject({
    employee_id: z.uuid(),
    account_id: z.uuid().nullable(),
  })
}
