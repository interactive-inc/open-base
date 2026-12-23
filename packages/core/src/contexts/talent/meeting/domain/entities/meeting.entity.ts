import { MeetingChangeValue } from "@open-base/core/talent/meeting/domain/values/meeting-change.value"

/** 直前の版のうち、次の版を確かめるのに使う項目。 */
type Previous = Readonly<{
  id: string
  expected_revision: number
  employee_id: string
  name: string
  partner_id: string
  status: "scheduled" | "recorded" | "cancelled"
  command: Readonly<{ starts_at: string; ends_at: string }>
}>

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
    previous: Previous | null,
    input: MeetingChangeValue,
    employeeId: string,
    now: Date,
  ) {
    const command = new MeetingChangeValue(input)

    if (
      previous
        ? previous.employee_id !== employeeId ||
          previous.id !== command.id ||
          previous.expected_revision + 1 !== command.expected_revision
        : command.expected_revision !== 0
    ) {
      return null
    }

    if (employeeId === command.partner_id) {
      return null
    }

    if (!previous) {
      if (command.action !== "schedule" && command.action !== "record") {
        return null
      }
    } else {
      if (
        previous.partner_id !== command.partner_id ||
        previous.status === "cancelled" ||
        command.action === "schedule"
      ) {
        return null
      }

      if (
        previous.status === "recorded" &&
        command.action !== "amend" &&
        command.action !== "cancel"
      ) {
        return null
      }

      if (previous.status === "scheduled" && command.action === "amend") {
        return null
      }

      if (
        command.action === "cancel" &&
        (command.name !== previous.name ||
          command.starts_at !== previous.command.starts_at ||
          command.ends_at !== previous.command.ends_at)
      ) {
        return null
      }
    }

    const status =
      command.action === "cancel"
        ? "cancelled"
        : command.action === "record" || command.action === "amend"
          ? "recorded"
          : "scheduled"

    if (status === "scheduled" && command.starts_at <= now.toISOString()) {
      return null
    }

    if (status === "recorded" && command.ends_at > now.toISOString()) {
      return null
    }

    return new MeetingEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      employeeId,
      name: command.name,
      partnerId: command.partner_id,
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
