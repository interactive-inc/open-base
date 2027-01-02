import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const text = (max: number) => z.string().trim().min(1).max(max)

/** 二つ目からの版の理由。最初の版では null。 */
const reason = text(1000).nullable()

const notice = z.strictObject({ notified_on: z.iso.date(), reference: text(200) }).nullable()

/** 安全運転管理者か副安全運転管理者の選任の一つの版。解任は `ends_on` を入れた版で残す。 */
export const drivingManagerInputSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    role: z.enum(["manager", "deputy"]),
    employee_id: z.string().regex(/^\S{1,128}$/),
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
