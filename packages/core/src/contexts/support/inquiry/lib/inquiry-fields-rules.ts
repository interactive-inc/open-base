import { z } from "zod"

export type InquiryStatus = (typeof INQUIRY_STATUSES)[number]

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const reason = z.string().trim().min(1).max(3000)

/** 件名の上限の文字数。 */
const MAX_INQUIRY_SUBJECT = 200

/** 問い合わせの内容と、対応の経過の一件の本文の上限の文字数。 */
const MAX_INQUIRY_BODY = 20000

/** 一度の本人の開示で返す問い合わせの上限。 */
const MAX_INQUIRY_DISCLOSURE = 50

/** 受け付けた経路。メール、電話、フォーム、チャット、対面、その他。 */
const INQUIRY_CHANNELS = ["email", "phone", "form", "chat", "in_person", "other"] as const

/**
 * 問い合わせの状態。新規、対応中、相手の返事待ち、解決、終了、再開。終了した問い合わせを再開すると、同じ問い合わせ
 * の続きとして `reopened` から進める。
 */
const INQUIRY_STATUSES = [
  "new",
  "in_progress",
  "waiting_on_customer",
  "resolved",
  "closed",
  "reopened",
] as const

/** 相手が消費者か事業者か。消費者契約法の区別に使う。分からなければ null。 */
const CUSTOMER_TYPES = ["consumer", "business"] as const

/** 前後の空白を含めて受け取ったまま残す文字列。空白だけの値は受け付けない。 */
const asGiven = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0, "blank")
export const inquiryFieldsRules = Object.freeze({
  id,
  revision,
  date,
  reason,
  MAX_INQUIRY_SUBJECT,
  MAX_INQUIRY_BODY,
  MAX_INQUIRY_DISCLOSURE,
  INQUIRY_CHANNELS,
  INQUIRY_STATUSES,
  CUSTOMER_TYPES,
  asGiven,
})
