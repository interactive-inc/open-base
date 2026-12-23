import type { ScheduleChangeValue } from "@open-base/core/attendance/schedule/domain/values/schedule-change.value"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { calendarDate } from "@open-base/core/lib/utils"

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: ScheduleChangeValue
  employeeId: string
  /** 最初の版で使った時間帯。業務日はこの時間帯で決め、後の版でも変えない。 */
  timeZone: string
}>

/** 勤務予定の版。時間外の申請は承認を受けてから反映し、取り消した予定と承認された予定には版を足さない。 */
export class ScheduleEntity {
  readonly version
  readonly employeeId
  readonly timeZone

  constructor(props: Props) {
    this.version = props.version
    this.employeeId = props.employeeId
    this.timeZone = props.timeZone
    Object.freeze(this)
  }

  /** 最初の版。先の予定か時間外の申請だけから始められる。 */
  static open(
    command: ScheduleChangeValue,
    context: Readonly<{ employeeId: string; now: Date; zone: string }>,
  ) {
    if (
      command.expected_revision !== 0 ||
      command.action === "apply" ||
      command.action === "cancel" ||
      (command.action === "plan" && command.starts_at <= context.now.toISOString())
    ) {
      return null
    }

    return new ScheduleEntity({
      version: command,
      employeeId: context.employeeId,
      timeZone: context.zone,
    })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  get status() {
    if (this.version.action === "plan") {
      return "planned"
    }

    if (this.version.action === "overtime") {
      return "requested"
    }

    return this.version.action === "apply" ? "approved" : "cancelled"
  }

  get businessDate() {
    return calendarDate(this.version.starts_at, this.timeZone)
  }

  /** 時間外の申請を承認に回す本文。申請の版でなければ無い。 */
  get approvalPayload() {
    if (this.version.action !== "overtime") {
      return null
    }

    return {
      attendance_record: JSON.stringify({
        type: "overtime",
        id: this.id,
        revision: this.revision,
        employee_id: this.employeeId,
        starts_at: this.version.starts_at,
        ends_at: this.version.ends_at,
        time_zone: this.timeZone,
        reason: this.version.reason,
      }),
    }
  }

  /** 次の版。承認の反映では、この申請の版に結び付いた承認を確かめる。認められない遷移なら null。 */
  change(
    command: ScheduleChangeValue,
    context: Readonly<{ employeeId: string; now: Date; approval: ApprovedSubmission | null }>,
  ) {
    if (
      command.id !== this.id ||
      context.employeeId !== this.employeeId ||
      command.expected_revision !== this.revision ||
      !this.accepts(command, context)
    ) {
      return null
    }

    return new ScheduleEntity({
      version: command,
      employeeId: this.employeeId,
      timeZone: this.timeZone,
    })
  }

  private accepts(
    command: ScheduleChangeValue,
    context: Readonly<{ now: Date; approval: ApprovedSubmission | null }>,
  ) {
    if (this.status === "cancelled" || this.status === "approved") {
      return false
    }

    if (command.action === "plan") {
      return this.status === "planned" && command.starts_at > context.now.toISOString()
    }

    if (command.action === "overtime") {
      return this.status === "requested"
    }

    if (!command.hasSamePeriod(this.version)) {
      return false
    }

    const payload = this.approvalPayload

    return (
      command.action === "cancel" ||
      (payload !== null && !!context.approval?.matches(command.application_number, payload))
    )
  }
}
