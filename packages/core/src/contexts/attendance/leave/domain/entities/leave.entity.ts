import { LeaveChangeValue } from "@open-base/core/attendance/leave/domain/values/leave-change.value"
import { leaveChange } from "@open-base/core/attendance/leave/lib/leave-constraints"
import { z } from "zod"
import { calendarDate } from "@open-base/core/lib/utils"

export const leaveSnapshotSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().nonnegative(),
  employee_id: z.uuid(),
  business_date: z.iso.date(),
  time_zone: z.string(),
  command: leaveChange,
  starts_at: z.iso.datetime(),
  ends_at: z.iso.datetime(),
  status: z.enum(["notified", "taken", "cancelled"]),
})
export type LeaveSnapshot = z.infer<typeof leaveSnapshotSchema>

type Props = Readonly<{
  id: string
  expectedRevision: number
  employeeId: string
  businessDate: string
  timeZone: string
  startsAt: string
  endsAt: string
  status: "cancelled" | "notified" | "taken"
  reason: string
  action: "notify" | "reschedule" | "take" | "cancel" | "correct"
  category: "other" | "annual" | "special"
  reference: string | undefined
}>

export class LeaveEntity {
  readonly id
  readonly expectedRevision
  readonly employeeId
  readonly businessDate
  readonly timeZone
  readonly startsAt
  readonly endsAt
  readonly status
  readonly reason
  readonly action
  readonly category
  readonly reference

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.employeeId = props.employeeId
    this.businessDate = props.businessDate
    this.timeZone = props.timeZone
    this.startsAt = props.startsAt
    this.endsAt = props.endsAt
    this.status = props.status
    this.reason = props.reason
    this.action = props.action
    this.category = props.category
    this.reference = props.reference
    Object.freeze(this)
  }
  static change(
    previous: LeaveSnapshot | null,
    input: LeaveChangeValue,
    employeeId: string,
    now: Date,
    zone: string,
  ) {
    const command = new LeaveChangeValue(input)

    if (!previous) {
      if (command.expected_revision !== 0 || command.action !== "notify") {
        return null
      }
    } else {
      if (
        previous.id !== command.id ||
        previous.employee_id !== employeeId ||
        previous.expected_revision + 1 !== command.expected_revision ||
        previous.status === "cancelled" ||
        previous.command.category !== command.category ||
        command.action === "notify"
      ) {
        return null
      }

      if (
        previous.status === "taken" &&
        command.action !== "correct" &&
        command.action !== "cancel"
      ) {
        return null
      }

      if (command.action === "correct" && previous.status !== "taken") {
        return null
      }

      if (
        (command.action === "take" || command.action === "cancel") &&
        (previous.starts_at !== command.starts_at || previous.ends_at !== command.ends_at)
      ) {
        return null
      }

      if (command.action === "cancel" && previous.status === "taken" && !command.reference) {
        return null
      }
    }

    const status =
      command.action === "take" || command.action === "correct"
        ? "taken"
        : command.action === "cancel"
          ? "cancelled"
          : "notified"

    if (status === "taken" && command.ends_at > now.toISOString()) {
      return null
    }

    const time_zone = previous?.time_zone ?? zone

    const fields: Readonly<LeaveSnapshot> = {
      id: command.id,
      expected_revision: command.expected_revision,
      employee_id: employeeId,
      command,
      starts_at: command.starts_at,
      ends_at: command.ends_at,
      status,
      business_date: calendarDate(command.starts_at, time_zone),
      time_zone,
    }

    return new LeaveEntity({
      id: fields.id,
      expectedRevision: fields.expected_revision,
      employeeId: fields.employee_id,
      businessDate: fields.business_date,
      timeZone: fields.time_zone,
      startsAt: fields.starts_at,
      endsAt: fields.ends_at,
      status: fields.status,
      reason: fields.command.reason,
      action: fields.command.action,
      category: fields.command.category,
      reference: fields.command.reference,
    })
  }
}
