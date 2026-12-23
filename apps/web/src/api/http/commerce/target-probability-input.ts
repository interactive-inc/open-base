import { z } from "zod"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const id = z.uuid().lowercase()

const expectedRevision = z.number().int().min(0).max(2147483646)

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(1000).optional()

/** 段階ごとの確度。0から100の整数の百分率。 */
const rate = z.number().int().min(0).max(100)

const ratesSchema = z.strictObject({
  lead: rate,
  qualified: rate,
  negotiating: rate,
})

/**
 * 期間の確度の一つの版。期間は一つの確度に一つで、登録した後は変えない。見通しは目標と同じ期間の確度の最新の版を使う。
 */
export const targetProbabilityInputSchema = z
  .strictObject({
    id: id,
    expected_revision: expectedRevision,
    starts_on: date,
    ends_on: date,
    rates: ratesSchema,
    action: z.enum(["define", "revise"]),
    reason: reason,
  })
  .refine((value) => value.starts_on <= value.ends_on, "invalid period")
