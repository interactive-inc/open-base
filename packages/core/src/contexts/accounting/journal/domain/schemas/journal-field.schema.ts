import { z } from "zod"

/** 取引の日付と期間の境目。暦の日付で持ち、時刻を持たない。 */
export const journalDateSchema = z.iso
  .date()
  .refine((value) => value >= "1900-01-01", "date out of range")

/** 勘定科目と補助科目の番号。導入先が決め、番号の体系は問わない。 */
export const journalCodeSchema = z.string().regex(/^[0-9A-Za-z][0-9A-Za-z_.-]{0,19}$/)

export const journalTextSchema = z.string().trim().min(1).max(200)
export const journalNoteSchema = z.string().trim().min(1).max(1000)

/** 円の整数。浮動小数点で計算しないよう、合計は `sumMinor` でBigIntにして足す。 */
export const journalMinorSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER)

export const journalExpectedRevisionSchema = z.number().int().min(0).max(2147483646)

/** 申請番号。Systemの申請と判断の番号で、承認を受けた申請だけを確定に使う。 */
export const journalApplicationNumberSchema = z.number().int().positive().max(2147483647)

/** 有効期間。`valid_until` はその日から使えない日で、期間に含まない。 */
export function isValidPeriod(value: { valid_from: string; valid_until: string | null }) {
  return value.valid_until === null || value.valid_from < value.valid_until
}

/** 有効期間がその日を含むか。 */
export function isValidOn(value: { valid_from: string; valid_until: string | null }, on: string) {
  return value.valid_from <= on && (value.valid_until === null || on < value.valid_until)
}

/** 金額をBigIntで足す。 */
export function sumMinor(amounts: readonly number[]) {
  return amounts.reduce((total, amount) => total + BigInt(amount), 0n)
}
