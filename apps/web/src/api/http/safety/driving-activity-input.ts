import { z } from "zod"

const id = z.uuid().lowercase()
const instant = z.iso.datetime({ offset: true })
const text = z.string().trim().min(1).max(1000)
const common = {
  id,
  expected_revision: z.number().int().min(0).max(2147483646),
  driver_employee_id: z.string().regex(/^\S{1,128}$/),
  recorded_on: z.iso.date(),
  status: z.enum(["recorded", "voided"]),
  reason: text.nullable(),
}

export const drivingActivityInputSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    ...common,
    kind: z.literal("plan"),
    vehicle_id: id,
    relief_driver_employee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .nullable(),
    started_at: instant,
    ended_at: instant,
    route: text,
  }),
  z.strictObject({
    ...common,
    kind: z.literal("roll_call"),
    vehicle_id: id,
    conducted_at: instant,
    plan: z.strictObject({ id, revision: z.number().int().min(1).max(2147483647) }).nullable(),
    decision: z.enum(["proceed", "hold", "cancel"]),
    instruction: text,
  }),
  z.strictObject({
    ...common,
    kind: z.literal("training"),
    instructor_employee_id: z.string().regex(/^\S{1,128}$/),
    started_at: instant,
    ended_at: instant,
    topic: text,
  }),
])
