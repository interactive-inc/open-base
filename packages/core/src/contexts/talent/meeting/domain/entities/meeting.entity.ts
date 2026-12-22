import { z } from "zod"
import { MeetingChangeValue } from "@open-base/core/talent/meeting/domain/values/meeting-change.value"

export const meetingSnapshotSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().nonnegative(),
  employee_id: z.uuid(),
  command: MeetingChangeValue.schema,
  name: z.string(),
  partner_id: z.uuid(),
  status: z.enum(["scheduled", "recorded", "cancelled"]),
})
export type MeetingSnapshot = z.infer<typeof meetingSnapshotSchema>

type Props = Readonly<{
  id: string
  baseRevision: number
  employeeId: string
  name: string
  partnerId: string
  status: "cancelled" | "recorded" | "scheduled"
  action: "record" | "amend" | "cancel" | "schedule" | "reschedule"
  startsAt: string
  endsAt: string
  notes: string | null
  followUp: string | null
  reason: string | undefined
}>

export class MeetingEntity {
  readonly id
  readonly baseRevision
  readonly employeeId
  readonly name
  readonly partnerId
  readonly status
  readonly action
  readonly startsAt
  readonly endsAt
  readonly notes
  readonly followUp
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.employeeId = props.employeeId
    this.name = props.name
    this.partnerId = props.partnerId
    this.status = props.status
    this.action = props.action
    this.startsAt = props.startsAt
    this.endsAt = props.endsAt
    this.notes = props.notes
    this.followUp = props.followUp
    this.reason = props.reason
    Object.freeze(this)
  }
  static change(
    previous: MeetingSnapshot | null,
    input: MeetingChangeValue,
    employeeId: string,
    now: Date,
  ) {
    const command = new MeetingChangeValue(input)
    const id = command.id
    const expected_revision = command.expected_revision

    if (
      previous
        ? previous.employee_id !== employeeId ||
          previous.id !== id ||
          previous.expected_revision + 1 !== expected_revision
        : expected_revision !== 0
    ) {
      return null
    }

    const partner_id = command.partner_id
    const action = command.action
    const name = command.name
    const starts_at = command.starts_at
    const ends_at = command.ends_at

    if (employeeId === partner_id) {
      return null
    }

    if (!previous) {
      if (action !== "schedule" && action !== "record") {
        return null
      }
    } else {
      if (
        previous.partner_id !== partner_id ||
        previous.status === "cancelled" ||
        action === "schedule"
      ) {
        return null
      }

      if (previous.status === "recorded" && action !== "amend" && action !== "cancel") {
        return null
      }

      if (previous.status === "scheduled" && action === "amend") {
        return null
      }

      if (
        action === "cancel" &&
        (name !== previous.name ||
          starts_at !== previous.command.starts_at ||
          ends_at !== previous.command.ends_at)
      ) {
        return null
      }
    }

    const status =
      action === "cancel"
        ? "cancelled"
        : action === "record" || action === "amend"
          ? "recorded"
          : "scheduled"

    if (status === "scheduled" && starts_at <= now.toISOString()) {
      return null
    }

    if (status === "recorded" && ends_at > now.toISOString()) {
      return null
    }

    return new MeetingEntity({
      id,
      baseRevision: expected_revision,
      employeeId,
      name,
      partnerId: partner_id,
      status,
      action: command.action,
      startsAt: command.starts_at,
      endsAt: command.ends_at,
      notes: command.notes,
      followUp: command.follow_up,
      reason: command.reason,
    })
  }
}
