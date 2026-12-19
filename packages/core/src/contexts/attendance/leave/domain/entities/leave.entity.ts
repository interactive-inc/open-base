import { z } from "zod"
import { calendarDate } from "@open-base/core/lib/text/calendar-date"
import {
  leaveCommandSchema,
  type LeaveCommand,
} from "@open-base/core/attendance/leave/domain/leave-command"

export const leaveSnapshotSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: z.number().int().nonnegative(),
  employee_id: z.uuid(),
  business_date: z.iso.date(),
  time_zone: z.string(),
  command: leaveCommandSchema,
  starts_at: z.iso.datetime(),
  ends_at: z.iso.datetime(),
  status: z.enum(["notified", "taken", "cancelled"]),
})
export type LeaveSnapshot = z.infer<typeof leaveSnapshotSchema>
export class LeaveEntity {
  private constructor(readonly snapshot: Readonly<LeaveSnapshot>) {}
  static change(
    previous: LeaveSnapshot | null,
    command: LeaveCommand,
    employeeId: string,
    now: Date,
    zone: string,
  ) {
    const { id, expected_revision, action, starts_at, ends_at } = command
    if (!previous) {
      if (expected_revision !== 0 || action !== "notify") return null
    } else {
      if (
        previous.id !== id ||
        previous.employee_id !== employeeId ||
        previous.expected_revision + 1 !== expected_revision ||
        previous.status === "cancelled" ||
        previous.command.category !== command.category ||
        action === "notify"
      )
        return null
      if (previous.status === "taken" && action !== "correct" && action !== "cancel") return null
      if (action === "correct" && previous.status !== "taken") return null
      if (
        (action === "take" || action === "cancel") &&
        (previous.starts_at !== starts_at || previous.ends_at !== ends_at)
      )
        return null
      if (action === "cancel" && previous.status === "taken" && !command.reference) return null
    }
    const status =
      action === "take" || action === "correct"
        ? "taken"
        : action === "cancel"
          ? "cancelled"
          : "notified"
    if (status === "taken" && ends_at > now.toISOString()) return null
    const time_zone = previous?.time_zone ?? zone
    return new LeaveEntity({
      id,
      expected_revision,
      employee_id: employeeId,
      command,
      starts_at,
      ends_at,
      status,
      business_date: calendarDate(starts_at, time_zone),
      time_zone,
    })
  }
}
