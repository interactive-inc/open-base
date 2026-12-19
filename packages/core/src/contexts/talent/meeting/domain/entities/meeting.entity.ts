import { z } from "zod"
import {
  meetingCommandSchema,
  type MeetingCommand,
} from "@open-base/core/talent/meeting/domain/meeting-command"

export const meetingSnapshotSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: z.number().int().nonnegative(),
  employee_id: z.uuid(),
  command: meetingCommandSchema,
  name: z.string(),
  partner_id: z.uuid(),
  status: z.enum(["scheduled", "recorded", "cancelled"]),
})
export type MeetingSnapshot = z.infer<typeof meetingSnapshotSchema>

export class MeetingEntity {
  private constructor(readonly snapshot: Readonly<MeetingSnapshot>) {}
  static change(
    previous: MeetingSnapshot | null,
    input: MeetingCommand,
    employeeId: string,
    now: Date,
  ) {
    const command = meetingCommandSchema.parse(input)
    const { id, expected_revision } = command
    if (
      previous
        ? previous.employee_id !== employeeId ||
          previous.id !== id ||
          previous.expected_revision + 1 !== expected_revision
        : expected_revision !== 0
    )
      return null
    const base = { id, expected_revision, employee_id: employeeId, command }

    const { partner_id, action, name, starts_at, ends_at } = command
    if (employeeId === partner_id) return null
    if (!previous) {
      if (action !== "schedule" && action !== "record") return null
    } else {
      if (
        previous.partner_id !== partner_id ||
        previous.status === "cancelled" ||
        action === "schedule"
      )
        return null
      if (previous.status === "recorded" && action !== "amend" && action !== "cancel") return null
      if (previous.status === "scheduled" && action === "amend") return null
      if (
        action === "cancel" &&
        (name !== previous.name ||
          starts_at !== previous.command.starts_at ||
          ends_at !== previous.command.ends_at)
      )
        return null
    }
    const status =
      action === "cancel"
        ? "cancelled"
        : action === "record" || action === "amend"
          ? "recorded"
          : "scheduled"
    if (status === "scheduled" && starts_at <= now.toISOString()) return null
    if (status === "recorded" && ends_at > now.toISOString()) return null
    return new MeetingEntity({ ...base, name, partner_id, status })
  }
}
