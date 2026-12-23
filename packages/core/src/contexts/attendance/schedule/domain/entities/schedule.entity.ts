import { ScheduleChangeValue } from "@open-base/core/attendance/schedule/domain/values/schedule-change.value"
import { scheduleChange } from "@open-base/core/attendance/schedule/lib/schedule-constraints"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { z } from "zod"
import { calendarDate } from "@open-base/core/lib/utils"

export const scheduleSnapshotSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().nonnegative(),
  employee_id: z.uuid(),
  business_date: z.iso.date(),
  time_zone: z.string(),
  approval_payload: z.strictObject({ attendance_record: z.string() }).nullable(),
  command: scheduleChange,
  starts_at: z.iso.datetime(),
  ends_at: z.iso.datetime(),
  status: z.enum(["planned", "requested", "approved", "cancelled"]),
})
export type ScheduleSnapshot = z.infer<typeof scheduleSnapshotSchema>

type Props = Readonly<{
  id: string
  expectedRevision: number
  employeeId: string
  businessDate: string
  timeZone: string
  approvalPayload: { attendance_record: string } | null
  startsAt: string
  endsAt: string
  status: "cancelled" | "requested" | "approved" | "planned"
  reason: string
  action: "cancel" | "plan" | "overtime" | "apply"
  applicationNumber: number | undefined
}>

export class ScheduleEntity {
  readonly id
  readonly expectedRevision
  readonly employeeId
  readonly businessDate
  readonly timeZone
  readonly approvalPayload
  readonly startsAt
  readonly endsAt
  readonly status
  readonly reason
  readonly action
  readonly applicationNumber

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.employeeId = props.employeeId
    this.businessDate = props.businessDate
    this.timeZone = props.timeZone
    this.approvalPayload = props.approvalPayload
    this.startsAt = props.startsAt
    this.endsAt = props.endsAt
    this.status = props.status
    this.reason = props.reason
    this.action = props.action
    this.applicationNumber = props.applicationNumber
    Object.freeze(this)
  }
  static change(
    previous: ScheduleSnapshot | null,
    input: ScheduleChangeValue,
    employeeId: string,
    now: Date,
    zone: string,
    approval: ApprovedSubmission | null = null,
  ) {
    const command = new ScheduleChangeValue(input)

    if (
      command.action === "apply" &&
      (!previous?.approval_payload ||
        !approval?.matches(command.application_number, previous.approval_payload))
    ) {
      return null
    }

    if (
      previous
        ? previous.id !== command.id ||
          previous.employee_id !== employeeId ||
          previous.expected_revision + 1 !== command.expected_revision ||
          previous.status === "cancelled" ||
          previous.status === "approved"
        : command.expected_revision !== 0
    ) {
      return null
    }

    const same =
      previous && command.starts_at === previous.starts_at && command.ends_at === previous.ends_at

    if (command.action === "apply" && (!same || previous?.status !== "requested")) {
      return null
    }

    if (command.action === "cancel" && !same) {
      return null
    }

    if (
      command.action === "plan" &&
      (command.starts_at <= now.toISOString() || (previous && previous.status !== "planned"))
    ) {
      return null
    }

    if (command.action === "overtime" && previous && previous.status !== "requested") {
      return null
    }

    const status =
      command.action === "plan"
        ? "planned"
        : command.action === "overtime"
          ? "requested"
          : command.action === "apply"
            ? "approved"
            : "cancelled"

    const time_zone = previous?.time_zone ?? zone

    const approval_payload =
      command.action === "overtime"
        ? {
            attendance_record: JSON.stringify({
              type: "overtime",
              id: command.id,
              revision: command.expected_revision + 1,
              employee_id: employeeId,
              starts_at: command.starts_at,
              ends_at: command.ends_at,
              time_zone,
              reason: command.reason,
            }),
          }
        : null

    const fields: Readonly<ScheduleSnapshot> = {
      id: command.id,
      expected_revision: command.expected_revision,
      employee_id: employeeId,
      command,
      starts_at: command.starts_at,
      ends_at: command.ends_at,
      status,
      business_date: calendarDate(command.starts_at, time_zone),
      time_zone,
      approval_payload,
    }

    return new ScheduleEntity({
      id: fields.id,
      expectedRevision: fields.expected_revision,
      employeeId: fields.employee_id,
      businessDate: fields.business_date,
      timeZone: fields.time_zone,
      approvalPayload: fields.approval_payload,
      startsAt: fields.starts_at,
      endsAt: fields.ends_at,
      status: fields.status,
      reason: fields.command.reason,
      action: fields.command.action,
      applicationNumber: fields.command.application_number,
    })
  }
}
