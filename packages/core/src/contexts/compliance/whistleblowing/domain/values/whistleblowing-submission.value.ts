import { z } from "zod"
import { whistleblowingFieldsRules } from "@open-base/core/compliance/whistleblowing/lib/whistleblowing-fields-rules"

export type WhistleblowingKind = (typeof WhistleblowingSubmissionValue.WHISTLEBLOWING_KINDS)[number]

export type WhistleblowingSubmission = Props

type Props = Readonly<{
  kind:
    | "other"
    | "public_interest"
    | "power_harassment"
    | "sexual_harassment"
    | "maternity_harassment"
    | "customer_harassment"
  identity: { type: "anonymous" } | { type: "named"; name: string; contact: string }
  relationship:
    | "employee"
    | "other"
    | "former_employee"
    | "officer"
    | "freelancer"
    | "former_freelancer"
    | null
  subject: string
  body: string
  personnel_action_ids: string[]
  sensitive_information_consent: boolean
}>

export class WhistleblowingSubmissionValue {
  readonly kind
  readonly identity
  readonly relationship
  readonly subject
  readonly body
  readonly personnel_action_ids
  readonly sensitive_information_consent

  constructor(props: Props) {
    const value = WhistleblowingSubmissionValue.schema.parse(props)

    this.kind = value.kind
    this.identity = value.identity
    this.relationship = value.relationship
    this.subject = value.subject
    this.body = value.body
    this.personnel_action_ids = value.personnel_action_ids
    this.sensitive_information_consent = value.sensitive_information_consent
    Object.freeze(this)
  }

  /**
   * 通報と相談の種類。公益通報、パワーハラスメント、セクシュアルハラスメント、妊娠・出産・育児休業などに関する
   * ハラスメント、カスタマーハラスメント、その他。通報者が選んだ種類で、公益通報に当たるかは判定しない。
   */
  static readonly WHISTLEBLOWING_KINDS = [
    "public_interest",
    "power_harassment",
    "sexual_harassment",
    "maternity_harassment",
    "customer_harassment",
    "other",
  ] as const

  /**
   * 通報者が申し出た立場。従業員、退職した人、役員、業務を受託する人（フリーランス）、受託していた人、その他。
   * 申し出のまま残し、Companyの名簿と照合しない。
   */
  static readonly WHISTLEBLOWING_RELATIONSHIPS = [
    "employee",
    "former_employee",
    "officer",
    "freelancer",
    "former_freelancer",
    "other",
  ] as const

  /**
   * 通報者を名乗るかどうか。匿名ならこの区分のほかに通報者を指す値を持たない。記名なら通報者が書いた名前と連絡先を
   * 受け取ったまま残し、アカウントや従業員と結び付けない。
   */
  static readonly whistleblowingIdentitySchema = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("anonymous") }),
    z.strictObject({
      type: z.literal("named"),
      name: whistleblowingFieldsRules.asGiven(200),
      contact: whistleblowingFieldsRules.asGiven(500),
    }),
  ])

  /**
   * 受け付ける通報と相談。識別子と受け付けた日はサーバーが決め、送った人のアカウント、主体、セッション、IPアドレスは
   * 受け取らず残さない。人事の発令との関係は発令の識別子だけを持ち、発令の中身を写さない。
   */
  static readonly schema = z.strictObject({
    kind: z.enum(WhistleblowingSubmissionValue.WHISTLEBLOWING_KINDS),
    identity: WhistleblowingSubmissionValue.whistleblowingIdentitySchema,
    relationship: z.enum(WhistleblowingSubmissionValue.WHISTLEBLOWING_RELATIONSHIPS).nullable(),
    subject: whistleblowingFieldsRules.text(200),
    body: whistleblowingFieldsRules.asGiven(10000),
    personnel_action_ids: whistleblowingFieldsRules.distinct(whistleblowingFieldsRules.id, 10),
    /** 要配慮個人情報を含めて送ることへの通報者の同意。同意の有無を残すだけで、法令上の要否は判定しない。 */
    sensitive_information_consent: z.boolean(),
  })
}
