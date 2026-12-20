import { z } from "zod"

const id = z.uuid().lowercase()
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
/** 通知の題名にもなるため、改行などの制御文字を含めない。 */
const title = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^\P{Cc}+$/u, "control characters are not allowed")
const unique = (ids: readonly string[]) => new Set(ids).size === ids.length

/** 一つの告知の対象者を一度に固定する上限。通知と確認の記録を一つのバッチで扱える数に抑える。 */
export const MAX_ANNOUNCEMENT_RECIPIENTS = 1000

/**
 * 告知の対象。全員、主務の組織、従業員の指定のどれか。誰が当たるかは掲載した日に Company の
 * 在籍と所属で決め、版に固定する。
 */
export const announcementAudienceSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("all") }),
  z.strictObject({
    type: z.literal("organization_units"),
    organization_unit_ids: z.array(id).min(1).max(20).refine(unique, "duplicate unit"),
  }),
  z.strictObject({
    type: z.literal("employees"),
    employee_ids: z.array(id).min(1).max(200).refine(unique, "duplicate employee"),
  }),
])
export type AnnouncementAudience = z.infer<typeof announcementAudienceSchema>

/**
 * 告知の一つの版。下書き（drafted）、下書きの訂正（revised）、掲載（published）、掲載した後の訂正
 * （amended）、取り下げ（withdrawn）を `change` で区別する。掲載の開始日はサーバーが掲載した日に決める。
 */
export const announcementCommandSchema = z.strictObject({
  id,
  expected_revision: z.number().int().min(0).max(2147483646),
  title,
  body: z.string().trim().min(1).max(10000),
  audience: announcementAudienceSchema,
  ends_on: date,
  requires_acknowledgment: z.boolean(),
  change: z.strictObject({
    type: z.enum(["drafted", "revised", "published", "amended", "withdrawn"]),
  }),
  /** 変えた理由。告知は危険度が低いので省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(1000).optional(),
})
export type AnnouncementCommand = z.infer<typeof announcementCommandSchema>

/** 掲載中の告知を確認した記録。確認するのは本文の版（`content_revision`）。 */
export const acknowledgmentCommandSchema = z.strictObject({
  revision: z.number().int().min(1).max(2147483647),
})
export type AcknowledgmentCommand = z.infer<typeof acknowledgmentCommandSchema>

/** 未確認の人への通知。本文の版を指定し、版が変わっていれば送らない。 */
export const reminderCommandSchema = z.strictObject({
  revision: z.number().int().min(1).max(2147483647),
  /** 知らせる理由。省ける。書いたときは通知の記録に残す。 */
  reason: z.string().trim().min(1).max(1000).optional(),
})
export type ReminderCommand = z.infer<typeof reminderCommandSchema>
