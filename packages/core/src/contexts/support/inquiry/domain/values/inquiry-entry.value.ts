import { z } from "zod"
import { inquiryFieldsRules } from "@open-base/core/support/inquiry/lib/inquiry-fields-rules"

export type InquiryEntryChange = Props

export type StoredInquiryEntry = z.infer<typeof InquiryEntryValue.storedInquiryEntrySchema>

type Props = Readonly<{
  id: string
  expected_revision: 0
  inquiry_id: string
  kind: "response" | "note"
  channel: "other" | "email" | "in_person" | "phone" | "form" | "chat" | null
  corrects_id: string | null
  body: string
}>

export class InquiryEntryValue {
  readonly id
  readonly expected_revision
  readonly inquiry_id
  readonly kind
  readonly channel
  readonly corrects_id
  readonly body

  constructor(props: Props) {
    const value = InquiryEntryValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.inquiry_id = value.inquiry_id
    this.kind = value.kind
    this.channel = value.channel
    this.corrects_id = value.corrects_id
    this.body = value.body
    Object.freeze(this)
  }

  /** 対応の経過の種類。相手への回答（response）と社内のメモ（note）。 */
  static readonly INQUIRY_ENTRY_KINDS = ["response", "note"] as const

  /**
   * 対応の経過の一件。追記だけで、版を足さない。訂正は訂正する記録を指す新しい記録を足し、元の記録を残す。一つの
   * 記録を訂正できるのは一度で、訂正をさらに訂正するときは訂正の記録を指す。回答は相手への返事を記録するだけで送らず、
   * 送る経路（`channel`）を持つ。送信はSystemの配信が担う。宣伝の内容は回答に含めない。
   */
  private static readonly inquiryEntryObject = z.strictObject({
    id: inquiryFieldsRules.id,
    expected_revision: z.literal(0),
    inquiry_id: inquiryFieldsRules.id,
    kind: z.enum(InquiryEntryValue.INQUIRY_ENTRY_KINDS),
    channel: z.enum(inquiryFieldsRules.INQUIRY_CHANNELS).nullable(),
    corrects_id: inquiryFieldsRules.id.nullable(),
    body: z.string().trim().min(1).max(inquiryFieldsRules.MAX_INQUIRY_BODY),
  })

  static readonly schema = InquiryEntryValue.inquiryEntryObject
    .refine(
      (value) => (value.kind === "response") === (value.channel !== null),
      "a response has a channel and a note has none",
    )
    .refine((value) => value.corrects_id !== value.id, "an entry cannot correct itself")

  /** 保存した対応の経過。消去した問い合わせの記録は本文が null になる。 */
  static readonly storedInquiryEntrySchema = InquiryEntryValue.inquiryEntryObject.extend({
    body: z.string().nullable(),
  })
}
