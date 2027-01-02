import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const text = (max: number) => z.string().trim().min(1).max(max)

/** 通報ごとに担当者を外す記録の一つの版。 */
export const whistleblowingExclusionInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  report_id: id,
  employee_id: z.string().regex(/^\S{1,128}$/),
  basis: z.enum(["self_declared", "recorded"]),
  status: z.enum(["excluded", "lifted"]),
  reason: text(1000),
})
