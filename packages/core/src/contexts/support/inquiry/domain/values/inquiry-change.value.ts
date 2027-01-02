import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const channel = z.enum(["email", "phone", "form", "chat", "in_person", "other"])
const status = z.enum([
  "new",
  "in_progress",
  "waiting_on_customer",
  "resolved",
  "closed",
  "reopened",
])

/** 前後の空白を含めて受け取ったまま残す文字列。空白だけの値は受け付けない。 */
const asGiven = z.string().refine((value) => value.trim().length > 0, "blank")

/** 電話番号。全角の数字と記号は半角にそろえ、書き方が違っても同じ番号として引けるようにする。 */
const number = z.string().normalize("NFKC").trim().min(1)

type Props = Readonly<{
  id: string
  expected_revision: number
  subject: string
  body: string
  channel: "in_person" | "other" | "email" | "phone" | "form" | "chat"
  received_at: string
  requester:
    | { type: "person"; person_id: string; contact_id: string | null }
    | { type: "organization"; organization_id: string }
    | { type: "counterparty"; counterparty_id: string }
    | { type: "employee"; employee_id: string }
    | {
        type: "unknown"
        name: string | null
        organization_name: string | null
        title: string | null
        email: string | null
        phone: string | null
        address: string | null
        corporate_number: string | null
      }
  customer_type: "consumer" | "business" | null
  assignee_id: string | null
  lead_id?: string | null | undefined
  opportunity_id?: string | null | undefined
  status: "closed" | "new" | "in_progress" | "waiting_on_customer" | "resolved" | "reopened"
  reason?: string | undefined
}>

const schema = z.strictObject({
  id,
  expected_revision: revision,
  /** メールの件名は1行998字までなので、そのまま入る長さにする。 */
  subject: z.string().trim().min(1).max(1000),
  /** 内容。資料の請求のように書かれていないことがあるので、空の文字列も受け付ける。 */
  body: z.string().trim(),
  channel,
  received_at: z.iso.datetime({ offset: true }),
  requester: z.discriminatedUnion("type", [
    z.strictObject({
      type: z.literal("person"),
      person_id: id,
      contact_id: id.nullable(),
    }),
    z.strictObject({ type: z.literal("organization"), organization_id: id }),
    z.strictObject({ type: z.literal("counterparty"), counterparty_id: id }),
    z.strictObject({ type: z.literal("employee"), employee_id: z.string().regex(/^\S{1,128}$/) }),
    z
      .strictObject({
        type: z.literal("unknown"),
        name: asGiven.nullable(),
        organization_name: asGiven.nullable(),
        title: asGiven.nullable(),
        email: asGiven.nullable(),
        phone: number.nullable(),
        address: asGiven.nullable(),
        corporate_number: z
          .string()
          .regex(/^\d{13}$/u)
          .nullable(),
      })
      .refine((requester) => InquiryChangeValue.isTraceable(requester), "untraceable requester"),
  ]),
  customer_type: z.enum(["consumer", "business"]).nullable(),
  assignee_id: id.nullable(),
  /** 問い合わせから生まれたリード。省いた版は前の版のものを引き継ぎ、null で外す。 */
  lead_id: id.nullable().optional(),
  /** 問い合わせから生まれた商談。引き継ぎ方はリードと同じ。 */
  opportunity_id: id.nullable().optional(),
  status,
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(3000).optional(),
})

/**
 * 問い合わせの版。件名、内容、経路、受け付けた日時、相手は最初の版から変えず、対応の経過は別の記録に追記する。
 * 相手は社外の人物（任意でその人の連絡先の一つ）、社外の組織、取引先、社内の従業員、台帳にいない相手のどれか。台帳に
 * いない相手は、名乗った名前、会社名、役職、メールアドレス、電話、住所を分けて受け取ったまま残し、名前やメールアドレスの
 * 一致で人物や組織に結び付けない。法人番号を名乗った場合は13桁で持ち、組織の法人番号との一致を結び付けの根拠にできる。
 * 担当者はSystemの主体（人かエージェント）で、版を足して替える。消費者か事業者かは分かったときに版を足して記録する。
 * 問い合わせから生まれたリードと商談は、どの版でも指せて、指し直せる。リードや商談を読めない人もほかの項目を進められる
 * よう、省いた版は前の版のものを引き継ぐ。
 * 公益通報はこの記録で受け付けず、通報の機能で受け付ける。
 */
export class InquiryChangeValue {
  readonly id
  readonly expected_revision
  readonly subject
  readonly body
  readonly channel
  readonly received_at
  readonly requester
  readonly customer_type
  readonly assignee_id
  readonly lead_id
  readonly opportunity_id
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.subject = value.subject
    this.body = value.body
    this.channel = value.channel
    this.received_at = value.received_at
    this.requester = value.requester
    this.customer_type = value.customer_type
    this.assignee_id = value.assignee_id
    this.lead_id = value.lead_id
    this.opportunity_id = value.opportunity_id
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }

  /** 台帳にいない相手を後からたどれるか。名前、会社名、メールアドレス、電話のどれも無いと、返事も結び付けもできない。 */
  static isTraceable(
    this: void,
    requester: {
      name: string | null
      organization_name: string | null
      email: string | null
      phone: string | null
    },
  ) {
    return (
      requester.name !== null ||
      requester.organization_name !== null ||
      requester.email !== null ||
      requester.phone !== null
    )
  }
}
