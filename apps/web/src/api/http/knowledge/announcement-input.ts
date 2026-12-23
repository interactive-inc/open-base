import { z } from "zod"

const id = z.uuid().lowercase()
const unique = (ids: readonly string[]) => new Set(ids).size === ids.length

/** 告知の一つの版。掲載の開始日は受け取らず、サーバーが掲載した日に決める。 */
export const announcementInputSchema = z.strictObject({
  id,
  expected_revision: z.number().int().min(0).max(2147483646),
  /** 通知の題名にもなるため、改行などの制御文字を含めない。 */
  title: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .regex(/^\P{Cc}+$/u, "control characters are not allowed"),
  body: z.string().trim().min(1).max(10000),
  audience: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("all") }),
    z.strictObject({
      type: z.literal("organization_units"),
      organization_unit_ids: z.array(id).min(1).max(20).refine(unique, "duplicate unit"),
    }),
    z.strictObject({
      type: z.literal("employees"),
      employee_ids: z.array(id).min(1).max(200).refine(unique, "duplicate employee"),
    }),
  ]),
  ends_on: z.iso.date().refine((value) => value >= "1900-01-01", "date out of range"),
  requires_acknowledgment: z.boolean(),
  change: z.strictObject({
    type: z.enum(["drafted", "revised", "published", "amended", "withdrawn"]),
  }),
  /** 変えた理由。告知は危険度が低いので省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(1000).optional(),
})
