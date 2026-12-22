import { z } from "zod"
import { whistleblowingFieldsRules } from "@open-base/core/compliance/whistleblowing/lib/whistleblowing-fields-rules"

export type WhistleblowingNotice = Props

type Props = Readonly<{
  id: string
  expected_revision: number
  informed_on: string
  method: "other" | "posting" | "email" | "meeting" | "training" | "regulation"
  audience: string
  summary: string
  content:
    | { type: "attachment"; attachment_id: string; sha256: string }
    | { type: "text_hash"; sha256: string }
    | null
  status: "recorded" | "voided"
  reason: string | null
}>

export class WhistleblowingNoticeValue {
  readonly id
  readonly expected_revision
  readonly informed_on
  readonly method
  readonly audience
  readonly summary
  readonly content
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = WhistleblowingNoticeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.informed_on = value.informed_on
    this.method = value.method
    this.audience = value.audience
    this.summary = value.summary
    this.content = value.content
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }

  /** 周知の方法。掲示、メール、説明会、研修、規程、その他。 */
  static readonly WHISTLEBLOWING_NOTICE_METHODS = [
    "posting",
    "email",
    "meeting",
    "training",
    "regulation",
    "other",
  ] as const

  /** 周知した内容の原本。Systemの添付の識別子と内容のハッシュか、本文のハッシュで指す。 */
  static readonly whistleblowingNoticeContentSchema = z.discriminatedUnion("type", [
    z.strictObject({
      type: z.literal("attachment"),
      attachment_id: whistleblowingFieldsRules.id,
      sha256: whistleblowingFieldsRules.sha256,
    }),
    z.strictObject({ type: z.literal("text_hash"), sha256: whistleblowingFieldsRules.sha256 }),
  ])

  /**
   * 周知の記録の版。周知した日、方法、相手、要約、原本を持つ。二つ目からの版は理由を持ち、取り消した記録は
   * `voided` の版で残す。周知が法令に足りるかは判定しない。
   */
  static readonly schema = z
    .strictObject({
      id: whistleblowingFieldsRules.id,
      expected_revision: whistleblowingFieldsRules.revision,
      informed_on: whistleblowingFieldsRules.date,
      method: z.enum(WhistleblowingNoticeValue.WHISTLEBLOWING_NOTICE_METHODS),
      audience: whistleblowingFieldsRules.text(500),
      summary: whistleblowingFieldsRules.text(3000),
      content: WhistleblowingNoticeValue.whistleblowingNoticeContentSchema.nullable(),
      status: z.enum(["recorded", "voided"]),
      reason: whistleblowingFieldsRules.text(1000).nullable(),
    })
    .refine((value) => value.expected_revision === 0 || value.reason !== null, {
      message: "reason required",
      path: ["reason"],
    })
}
