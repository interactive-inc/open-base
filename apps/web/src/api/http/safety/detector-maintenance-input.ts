import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const text = (max: number) => z.string().trim().min(1).max(max)

/** 二つ目からの版の理由。最初の版では null。 */
const reason = text(1000).nullable()

const recorded = z.enum(["recorded", "voided"])

/** 検知器の点検と手入れの一つの版。 */
export const detectorMaintenanceInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  detector_id: id,
  performed_on: z.iso.date(),
  performer_employee_id: z.string().regex(/^\S{1,128}$/),
  kind: z.enum([
    "operation_check",
    "negative_check",
    "positive_check",
    "repair",
    "replacement",
    "other",
  ]),
  result: z.enum(["working", "not_working"]),
  note: text(1000).nullable(),
  /** 版を記録する会社の今日。 */
  recorded_on: z.iso.date(),
  status: recorded,
  reason,
})
