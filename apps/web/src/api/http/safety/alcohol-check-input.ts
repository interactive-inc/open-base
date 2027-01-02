import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const instant = z.iso.datetime({ offset: true })

const text = (max: number) => z.string().trim().min(1).max(max)

/** 二つ目からの版の理由。最初の版では null。 */
const reason = text(1000).nullable()

const recorded = z.enum(["recorded", "voided"])

/** 運転の前か後の、酒気帯びの有無の確認の一つの版。検知器を用いなかったときは `detector` を null にする。 */
export const alcoholCheckInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  phase: z.enum(["before", "after"]),
  driver_employee_id: z.string().regex(/^\S{1,128}$/),
  checker_employee_id: z.string().regex(/^\S{1,128}$/),
  vehicle_id: id,
  checked_at: instant,
  observation: z.strictObject({
    method: z.enum(["in_person", "video", "voice", "other"]),
    note: text(1000).nullable(),
  }),
  detector: z.strictObject({ detector_id: id, result: z.enum(["present", "absent"]) }).nullable(),
  instruction: text(1000).nullable(),
  /** 版を記録する会社の今日。 */
  recorded_on: z.iso.date(),
  status: recorded,
  reason,
})
