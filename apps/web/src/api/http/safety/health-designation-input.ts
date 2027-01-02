import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date()

const text = (max: number) => z.string().trim().min(1).max(max)

/** 重なりの無い一覧。 */
const distinct = <T extends z.ZodType>(item: T, min: number, max: number) =>
  z
    .array(item)
    .min(min)
    .max(max)
    .refine((values) => new Set(values).size === values.length, "duplicate")

/** 健康の情報の担当者の指定の一つの版。 */
export const healthDesignationInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  employee_id: z.string().regex(/^\S{1,128}$/),
  role: z.enum(["occupational_physician", "health_supervisor", "personnel_staff", "other_staff"]),
  /** 受け持つ記録の範囲。 */
  scopes: distinct(z.enum(["checkup", "interview", "stress_check"]), 1, 3),
  status: z.enum(["proposed", "withdrawn", "designated", "released"]),
  acknowledged_on: date.nullable(),
  change: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("proposed") }),
    z.strictObject({ type: z.literal("withdrawn") }),
    z.strictObject({
      type: z.literal("designated"),
      application_number: z.number().int().positive().max(2147483647),
    }),
    z.strictObject({ type: z.literal("acknowledged") }),
    z.strictObject({ type: z.literal("released") }),
  ]),
  reason: text(1000),
})
