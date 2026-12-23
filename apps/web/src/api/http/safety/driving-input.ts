import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const instant = z.iso.datetime({ offset: true })
const text = (max: number) => z.string().trim().min(1).max(max)

/** 二つ目からの版の理由。最初の版では null。 */
const reason = text(1000).nullable()
const recorded = z.enum(["recorded", "voided"])
const notice = z.strictObject({ notified_on: z.iso.date(), reference: text(200) }).nullable()

/** 安全運転管理者か副安全運転管理者の選任の一つの版。解任は `ends_on` を入れた版で残す。 */
export const drivingManagerInputSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    role: z.enum(["manager", "deputy"]),
    employee_id: id,
    home_base: text(200),
    starts_on: z.iso.date(),
    ends_on: z.iso.date().nullable(),
    /** 公安委員会へ選任を届け出た日と参照。 */
    appointment_notice: notice,
    /** 公安委員会へ解任を届け出た日と参照。 */
    dismissal_notice: notice,
    status: z.enum(["designated", "voided"]),
    reason,
  })
  .refine((value) => value.ends_on === null || value.starts_on <= value.ends_on, {
    message: "ends before start",
    path: ["ends_on"],
  })
  .refine((value) => value.dismissal_notice === null || value.ends_on !== null, {
    message: "dismissal notice without end",
    path: ["dismissal_notice"],
  })

/** アルコール検知器の一つの版。 */
export const alcoholDetectorInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  label: text(100),
  home_base: text(200),
  status: z.enum(["in_use", "retired"]),
  reason,
})

/** 検知器の点検と手入れの一つの版。 */
export const detectorMaintenanceInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  detector_id: id,
  performed_on: z.iso.date(),
  performer_employee_id: id,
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

/** 運転の前か後の、酒気帯びの有無の確認の一つの版。検知器を用いなかったときは `detector` を null にする。 */
export const alcoholCheckInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  phase: z.enum(["before", "after"]),
  driver_employee_id: id,
  checker_employee_id: id,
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

/** 運転の日誌の一つの版。 */
export const drivingLogInputSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    driver_employee_id: id,
    vehicle_id: id,
    started_at: instant,
    ended_at: instant,
    distance_km: z.number().min(0).max(100000).nullable(),
    note: text(2000).nullable(),
    /** 版を記録する会社の今日。 */
    recorded_on: z.iso.date(),
    status: recorded,
    reason,
  })
  .refine((value) => Date.parse(value.started_at) < Date.parse(value.ended_at), {
    message: "ends before start",
    path: ["ended_at"],
  })
