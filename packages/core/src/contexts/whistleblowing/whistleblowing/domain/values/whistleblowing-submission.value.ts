import { hasUniqueKeys } from "@open-base/core/lib/utils"
import { z } from "zod"

const id = z.uuid().lowercase()
const text = (max: number) => z.string().trim().min(1).max(max)
/** 前後の空白を含めて受け取ったまま残す文字列。空白だけの値は受け付けない。 */
const asGiven = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0, "blank")
/** 重なりの無い一覧。 */
const distinct = <T extends z.ZodType>(item: T, max: number) =>
  z
    .array(item)
    .max(max)
    .refine((values) => hasUniqueKeys(values, (value) => JSON.stringify(value)), "duplicate")

/**
 * 通報と相談の種類。公益通報、パワーハラスメント、セクシュアルハラスメント、妊娠・出産・育児休業などに関する
 * ハラスメント、カスタマーハラスメント、その他。通報者が選んだ種類で、公益通報に当たるかは判定しない。
 */
const WHISTLEBLOWING_KINDS = [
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
const WHISTLEBLOWING_RELATIONSHIPS = [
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
const whistleblowingIdentitySchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("anonymous") }),
  z.strictObject({
    type: z.literal("named"),
    name: asGiven(200),
    contact: asGiven(500),
  }),
])

/**
 * 受け付ける通報と相談。識別子と受け付けた日はサーバーが決め、送った人のアカウント、主体、セッション、IPアドレスは
 * 受け取らず残さない。人事の発令との関係は発令の識別子だけを持ち、発令の中身を写さない。
 */
const schema = z.strictObject({
  kind: z.enum(WHISTLEBLOWING_KINDS),
  identity: whistleblowingIdentitySchema,
  relationship: z.enum(WHISTLEBLOWING_RELATIONSHIPS).nullable(),
  subject: text(200),
  body: asGiven(10000),
  personnel_action_ids: distinct(id, 10),
  /** 要配慮個人情報を含めて送ることへの通報者の同意。同意の有無を残すだけで、法令上の要否は判定しない。 */
  sensitive_information_consent: z.boolean(),
})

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
    const value = schema.parse(props)

    this.kind = value.kind
    this.identity = value.identity
    this.relationship = value.relationship
    this.subject = value.subject
    this.body = value.body
    this.personnel_action_ids = value.personnel_action_ids
    this.sensitive_information_consent = value.sensitive_information_consent
    Object.freeze(this)
  }
}
