import { sourceVerificationSchema } from "@open-base/core/lib/validation/source-verification.schema"
import { z } from "zod"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const employee = z.string().regex(/^\S{1,128}$/)

/** 一つの契約で数える席数の上限。 */
const MAX_LICENSE_SEATS = 100000

/**
 * 参照する契約の版。契約の台帳は取引先と版で照合するので、契約の相手の取引先も持つ。
 * 契約が有効かは、登録と参照を変えるときに保存と同じバッチで確かめる。
 */
const contractSchema = z.strictObject({
  id: z.uuid().lowercase(),
  revision: z.number().int().min(1).max(2147483647),
  counterparty_id: z.uuid().lowercase(),
})

/** ソフトウェアの契約の一つの版。登録、変更、終了を `action` で区別する。 */
export const licenseInputSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().min(0).max(2147483646),
  /** サービスの名前。 */
  name: z.string().trim().min(1).max(200),
  /** 契約の単位。プランの名前や、席を数える単位を書く。 */
  unit: z.string().trim().min(1).max(100),
  seats: z.number().int().min(1).max(MAX_LICENSE_SEATS),
  renews_on: date.nullable(),
  /** 契約の担当者の従業員。 */
  owner_id: employee,
  contract: contractSchema.nullable(),
  action: z.enum(["register", "amend", "end"]),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(1000).optional(),
  /** この版の内容を、何で、いつ確かめたか。省くと確かめていない版になる。前の版からは引き継がない。 */
  verification: sourceVerificationSchema.optional(),
})
