import { z } from "zod"
import { inquiryFieldsRules } from "@open-base/core/support/inquiry/lib/inquiry-fields-rules"

export type InquiryRequester = z.infer<typeof InquiryChangeValue.inquiryRequesterSchema>

export type StoredInquiry = z.infer<typeof InquiryChangeValue.storedInquirySchema>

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
    const value = InquiryChangeValue.schema.parse(props)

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

  /**
   * 問い合わせの相手。社外の人物（任意でその人の連絡先の一つ）、社外の組織、取引先、社内の従業員、台帳にいない相手の
   * どれか。台帳にいない相手は、名乗った名前と住所や連絡先を受け取ったまま残し、名前やメールアドレスの一致で人物や
   * 組織に結び付けない。法人番号を名乗った場合は13桁で持ち、組織の法人番号との一致を結び付けの根拠にできる。
   */
  private static readonly ledgerRequesters = [
    z.strictObject({
      type: z.literal("person"),
      person_id: inquiryFieldsRules.id,
      contact_id: inquiryFieldsRules.id.nullable(),
    }),
    z.strictObject({ type: z.literal("organization"), organization_id: inquiryFieldsRules.id }),
    z.strictObject({ type: z.literal("counterparty"), counterparty_id: inquiryFieldsRules.id }),
    z.strictObject({ type: z.literal("employee"), employee_id: inquiryFieldsRules.id }),
  ] as const

  static readonly inquiryRequesterSchema = z.discriminatedUnion("type", [
    ...InquiryChangeValue.ledgerRequesters,
    z.strictObject({
      type: z.literal("unknown"),
      name: inquiryFieldsRules.asGiven(200),
      address: inquiryFieldsRules.asGiven(500).nullable(),
      corporate_number: z
        .string()
        .regex(/^\d{13}$/u)
        .nullable(),
    }),
  ])

  /**
   * 問い合わせの版。件名、内容、経路、受け付けた日時、相手は最初の版から変えず、対応の経過は別の記録に追記する。
   * 担当者はSystemの主体（人かエージェント）で、版を足して替える。消費者か事業者かは分かったときに版を足して記録する。
   * 公益通報はこの記録で受け付けず、通報の機能で受け付ける。
   */
  static readonly schema = z.strictObject({
    id: inquiryFieldsRules.id,
    expected_revision: inquiryFieldsRules.revision,
    subject: z.string().trim().min(1).max(inquiryFieldsRules.MAX_INQUIRY_SUBJECT),
    body: z.string().trim().min(1).max(inquiryFieldsRules.MAX_INQUIRY_BODY),
    channel: z.enum(inquiryFieldsRules.INQUIRY_CHANNELS),
    received_at: z.iso.datetime({ offset: true }),
    requester: InquiryChangeValue.inquiryRequesterSchema,
    customer_type: z.enum(inquiryFieldsRules.CUSTOMER_TYPES).nullable(),
    assignee_id: inquiryFieldsRules.id.nullable(),
    status: z.enum(inquiryFieldsRules.INQUIRY_STATUSES),
    reason: inquiryFieldsRules.reason,
  })

  /**
   * 保存した問い合わせの版。消去した問い合わせは件名、内容、台帳にいない相手の名前と住所、理由が null になる。
   */
  static readonly storedInquirySchema = InquiryChangeValue.schema.extend({
    subject: z.string().nullable(),
    body: z.string().nullable(),
    reason: z.string().nullable(),
    requester: z.discriminatedUnion("type", [
      ...InquiryChangeValue.ledgerRequesters,
      z.strictObject({
        type: z.literal("unknown"),
        name: z.string().nullable(),
        address: z.string().nullable(),
        corporate_number: z.string().nullable(),
      }),
    ]),
  })
}
