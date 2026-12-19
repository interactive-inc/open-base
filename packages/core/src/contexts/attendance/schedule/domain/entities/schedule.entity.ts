import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { z } from "zod"
import { calendarDate } from "@open-base/core/lib/text/calendar-date"
import {
  scheduleCommandSchema,
  type ScheduleCommand,
} from "@open-base/core/attendance/schedule/domain/schedule-command"

export const scheduleSnapshotSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: z.number().int().nonnegative(),
  employee_id: z.uuid(),
  business_date: z.iso.date(),
  time_zone: z.string(),
  approval_payload: z.strictObject({ attendance_record: z.string() }).nullable(),
  command: scheduleCommandSchema,
  starts_at: z.iso.datetime(),
  ends_at: z.iso.datetime(),
  status: z.enum(["planned", "requested", "approved", "cancelled"]),
})
export type ScheduleSnapshot = z.infer<typeof scheduleSnapshotSchema>
export class ScheduleEntity {
  private constructor(readonly snapshot: Readonly<ScheduleSnapshot>) {}
  static change(
    previous: ScheduleSnapshot | null,
    command: ScheduleCommand,
    employeeId: string,
    now: Date,
    zone: string,
    approval?: ApprovedSubmission,
  ) {
    if (
      command.action === "apply" &&
      (!previous?.approval_payload ||
        !approval?.matches(command.application_number, previous.approval_payload))
    )
      return null
    const { id, expected_revision, action, starts_at, ends_at } = command
    if (
      previous
        ? previous.id !== id ||
          previous.employee_id !== employeeId ||
          previous.expected_revision + 1 !== expected_revision ||
          previous.status === "cancelled" ||
          previous.status === "approved"
        : expected_revision !== 0
    )
      return null
    const same = previous && starts_at === previous.starts_at && ends_at === previous.ends_at
    if (action === "apply" && (!same || previous?.status !== "requested")) return null
    if (action === "cancel" && !same) return null
    if (
      action === "plan" &&
      (starts_at <= now.toISOString() || (previous && previous.status !== "planned"))
    )
      return null
    if (action === "overtime" && previous && previous.status !== "requested") return null
    const status =
      action === "plan"
        ? "planned"
        : action === "overtime"
          ? "requested"
          : action === "apply"
            ? "approved"
            : "cancelled"
    const time_zone = previous?.time_zone ?? zone
    const approval_payload =
      action === "overtime"
        ? {
            attendance_record: JSON.stringify({
              type: "overtime",
              id,
              revision: expected_revision + 1,
              employee_id: employeeId,
              starts_at,
              ends_at,
              time_zone,
              reason: command.reason,
            }),
          }
        : null
    return new ScheduleEntity({
      id,
      expected_revision,
      employee_id: employeeId,
      command,
      starts_at,
      ends_at,
      status,
      business_date: calendarDate(starts_at, time_zone),
      time_zone,
      approval_payload,
    })
  }
}
