import { z } from "zod"

/** 交付の日、支払期日、取引の日付。暦の日付で持ち、時刻を持たない。 */
const dateSchema = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const textSchema = z.string().trim().min(1).max(200)

const noteSchema = z.string().trim().min(1).max(1000)

/** 円の整数。浮動小数点で計算しないよう、合計は `sumMinor` でBigIntにして足す。 */
const minorSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)

const positiveMinorSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER)

const revisionSchema = z.number().int().min(1).max(2147483647)

const expectedRevisionSchema = z.number().int().min(0).max(2147483646)

/** 申請番号。Systemの申請と判断の番号で、承認を受けた申請だけを交付と取消に使う。 */
const applicationNumberSchema = z.number().int().positive().max(2147483647)

/** 請求書の受け手か入金の支払い手。取引先の識別子、版、名称を版に固定する。 */
const counterpartySchema = z.strictObject({
  id: z.uuid(),
  revision: revisionSchema,
  name: textSchema,
})

/** 金額をBigIntで足す。 */
function sumMinor(amounts: readonly number[]) {
  return amounts.reduce((total, amount) => total + BigInt(amount), 0n)
}

/** 安全な整数に収まるか。 */
function isSafeMinor(this: void, value: bigint) {
  return value >= 0n && value <= BigInt(Number.MAX_SAFE_INTEGER)
}
export const invoiceFieldRules = Object.freeze({
  dateSchema,
  textSchema,
  noteSchema,
  minorSchema,
  positiveMinorSchema,
  revisionSchema,
  expectedRevisionSchema,
  applicationNumberSchema,
  counterpartySchema,
  sumMinor,
  isSafeMinor,
})
