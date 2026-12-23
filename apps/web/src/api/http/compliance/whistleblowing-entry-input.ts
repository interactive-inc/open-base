import { z } from "zod"

const id = z.uuid().lowercase()

const date = z.iso.date()

/** 前後の空白を含めて受け取ったまま残す文字列。空白だけの値は受け付けない。 */
const asGiven = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0, "blank")

/** 担当者の記録の一件。訂正は同じ通報の同じ種類の記録を `corrects_id` で指す。 */
export const whistleblowingEntryInputSchema = z.strictObject({
  id,
  expected_revision: z.literal(0),
  report_id: id,
  kind: z.enum(["investigation", "corrective_measure", "reporter_notice"]),
  occurred_on: date,
  body: asGiven(10000),
  corrects_id: id.nullable(),
})
