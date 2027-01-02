import { sourceVerificationSchema } from "@open-base/core/lib/validation/source-verification.schema"
import { z } from "zod"
import { BankAccountChangeValue } from "@open-base/core/external/bank-account/domain/values/bank-account-change.value"

const id = z.uuid().lowercase()
const text = z.string().trim().min(1).max(200)

/** 銀行、支店、口座の番号。書き方をそろえてから、形を確かめる。 */
const code = z.string().overwrite(BankAccountChangeValue.plainCode)

/**
 * 取引先の口座の一つの版。分からない番号と支店は null で渡す。省いた項目を空とみなさないので、訂正で値を消してしまうことが無い。
 * 名義の読みだけは省け、省くと同じ名義の前の版から引き継ぎ、null を渡すと外す。
 */
export const bankAccountInputSchema = z.strictObject({
  id,
  expected_revision: z.number().int().min(0).max(2147483646),
  counterparty_id: id,
  /** 国内の銀行の4桁の番号。国外は、BIC か、その国の銀行の番号。 */
  bank_code: code.regex(/^(?:\d{4}|[A-Z0-9]{6,12})$/).nullable(),
  bank_name: text,
  /** 国内の支店の3桁の番号。 */
  branch_code: code.regex(/^\d{3}$/).nullable(),
  branch_name: text.nullable(),
  type: z.enum(["ordinary", "checking", "savings", "other"]),
  /** 口座番号か IBAN。 */
  number: code.regex(/^[A-Z0-9]{1,34}$/),
  holder_name: text,
  holder_name_kana: text.nullable().optional(),
  status: z.enum(["active", "closed"]),
  /** 登録、訂正、使わなくなった理由。 */
  reason: z.string().trim().min(1).max(1000),
  /** この版の内容を、何で、いつ確かめたか。省くと確かめていない版になる。前の版からは引き継がない。 */
  verification: sourceVerificationSchema.optional(),
})
