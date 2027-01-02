import { z } from "zod"
import { InquiryChangeValue } from "@open-base/core/support/inquiry/domain/values/inquiry-change.value"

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

/** 電話番号。全角の数字と記号は半角にそろえる。 */
const number = z.string().normalize("NFKC").trim().min(1)

/**
 * 問い合わせの一つの版。台帳にいない相手は、名乗った名前、会社名、役職、メールアドレス、電話、住所を分けて渡す。名乗らなかった
 * 項目は省けて、null とみなす。相手は最初の版から変えないので、後の版で省いても値は消えず、最初の版と違う内容として断る。
 */
export const inquiryInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  /** メールの件名は1行998字までなので、そのまま入る長さにする。 */
  subject: z.string().trim().min(1).max(1000),
  /** 内容。書かれていなければ空の文字列にする。 */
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
        name: asGiven.nullable().default(null),
        organization_name: asGiven.nullable().default(null),
        title: asGiven.nullable().default(null),
        email: asGiven.nullable().default(null),
        phone: number.nullable().default(null),
        address: asGiven.nullable().default(null),
        corporate_number: z
          .string()
          .regex(/^\d{13}$/u)
          .nullable()
          .default(null),
      })
      .refine(InquiryChangeValue.isTraceable, "untraceable requester"),
  ]),
  customer_type: z.enum(["consumer", "business"]).nullable(),
  assignee_id: id.nullable(),
  /** 問い合わせから生まれたリード。省くと前の版のものを引き継ぎ、null で外す。 */
  lead_id: id.nullable().optional(),
  /** 問い合わせから生まれた商談。引き継ぎ方はリードと同じ。 */
  opportunity_id: id.nullable().optional(),
  status,
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(3000).optional(),
})
