import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const instant = z.iso.datetime({ offset: true })

const text = (max: number) => z.string().trim().min(1).max(max)

/** 二つ目からの版の理由。最初の版では null。 */
const reason = text(1000).nullable()

const recorded = z.enum(["recorded", "voided"])

/** 運転の日誌の一つの版。 */
export const drivingLogInputSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    driver_employee_id: z.string().regex(/^\S{1,128}$/),
    vehicle_id: id,
    duty: z.strictObject({ from: instant, to: instant }).optional(),
    started_at: instant,
    ended_at: instant,
    distance_km: z.number().min(0).max(100000).nullable(),
    note: text(2000).nullable(),
    /** 版を記録する会社の今日。 */
    recorded_on: z.iso.date(),
    status: recorded,
    reason,
  })
  .refine(
    (value) =>
      Date.parse(value.started_at) < Date.parse(value.ended_at) &&
      (!value.duty ||
        (Date.parse(value.duty.from) <= Date.parse(value.started_at) &&
          Date.parse(value.ended_at) <= Date.parse(value.duty.to))),
    {
      message: "ends before start",
      path: ["ended_at"],
    },
  )
