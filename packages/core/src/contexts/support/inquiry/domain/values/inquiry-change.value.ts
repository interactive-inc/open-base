import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const reason = z.string().trim().min(1).max(3000)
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
const asGiven = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0, "blank")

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
    | { type: "unknown"; name: string; address: string | null; corporate_number: string | null }
  customer_type: "consumer" | "business" | null
  assignee_id: string | null
  status: "closed" | "new" | "in_progress" | "waiting_on_customer" | "resolved" | "reopened"
  reason: string
}>

const schema = z.strictObject({
  id,
  expected_revision: revision,
  subject: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(20000),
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
    z.strictObject({ type: z.literal("employee"), employee_id: id }),
    z.strictObject({
      type: z.literal("unknown"),
      name: asGiven(200),
      address: asGiven(500).nullable(),
      corporate_number: z
        .string()
        .regex(/^\d{13}$/u)
        .nullable(),
    }),
  ]),
  customer_type: z.enum(["consumer", "business"]).nullable(),
  assignee_id: id.nullable(),
  status,
  reason,
})

/**
 * 問い合わせの版。件名、内容、経路、受け付けた日時、相手は最初の版から変えず、対応の経過は別の記録に追記する。
 * 相手は社外の人物（任意でその人の連絡先の一つ）、社外の組織、取引先、社内の従業員、台帳にいない相手のどれか。台帳に
 * いない相手は、名乗った名前と住所や連絡先を受け取ったまま残し、名前やメールアドレスの一致で人物や組織に結び付けない。
 * 法人番号を名乗った場合は13桁で持ち、組織の法人番号との一致を結び付けの根拠にできる。担当者はSystemの主体
 * （人かエージェント）で、版を足して替える。消費者か事業者かは分かったときに版を足して記録する。公益通報はこの記録で
 * 受け付けず、通報の機能で受け付ける。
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
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }
}
