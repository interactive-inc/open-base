import { z } from "zod"

/** 支払った日、証憑を受け取った日、払い戻した日。暦の日付で持ち、時刻を持たない。 */
export const expenseDateSchema = z.iso
  .date()
  .refine((value) => value >= "1900-01-01", "date out of range")

export const expenseTextSchema = z.string().trim().min(1).max(200)
export const expenseNoteSchema = z.string().trim().min(1).max(1000)

/** 円の整数。浮動小数点で計算しないよう、合計は `sumMinor` でBigIntにして足す。 */
export const expenseMinorSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)
export const expensePositiveMinorSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER)

export const expenseRevisionSchema = z.number().int().min(1).max(2147483647)
export const expenseExpectedRevisionSchema = z.number().int().min(0).max(2147483646)

/** 申請番号。Systemの申請と判断の番号で、承認を受けた申請だけを承認と取消の版に使う。 */
export const expenseApplicationNumberSchema = z.number().int().positive().max(2147483647)

/** 勘定科目の番号。仕訳の勘定科目と同じ形で、使えるかは仕訳の側が確かめる。 */
export const expenseAccountCodeSchema = z.string().regex(/^[0-9A-Za-z][0-9A-Za-z_.-]{0,19}$/)

/** 適格請求書発行事業者の登録番号。形だけを確かめ、実在と有効かは導入先が確かめる。 */
export const expenseRegistrationNumberSchema = z.string().regex(/^T\d{13}$/)

/** 金額をBigIntで足す。 */
export function sumMinor(amounts: readonly number[]) {
  return amounts.reduce((total, amount) => total + BigInt(amount), 0n)
}

/** 安全な整数に収まるか。 */
export function isSafeMinor(value: bigint) {
  return value >= 0n && value <= BigInt(Number.MAX_SAFE_INTEGER)
}

/** 二つの暦の日付の間の日数。`to` が `from` より前なら負になる。 */
export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000)
}
