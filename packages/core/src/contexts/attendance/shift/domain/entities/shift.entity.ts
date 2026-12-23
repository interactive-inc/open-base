import type { ShiftChangeValue } from "@open-base/core/attendance/shift/domain/values/shift-change.value"
import { ShiftTimelineValue } from "@open-base/core/attendance/shift/domain/values/shift-timeline.value"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { calendarDate } from "@open-base/core/lib/utils"

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: ShiftChangeValue
  employeeId: string
  /** 最初の版で使った時間帯。後の版でも変えない。 */
  timeZone: string
  /** 出勤した日。打刻が無い勤務では、訂正で申請した始まりの日。 */
  businessDate: string
  status: "void" | "closed" | "recorded" | "working" | "break" | "missing"
  startsAt: string | null
  endsAt: string | null
  breaks: { start: string; end: string | null }[]
  /** 承認を待っている申請。承認を反映するまで、勤務の時間と状態は変えない。 */
  pending: Readonly<{
    action: "void" | "correct" | "close"
    timeline: ShiftTimelineValue | null
  }> | null
}>

/** 勤務の版。打刻で始まりと休憩と終わりを足し、訂正、締め、無効は本人以外の承認を受けてから反映する。 */
export class ShiftEntity {
  /** 一回の勤務で打刻できる休憩の数。 */
  private static readonly MAX_PUNCHED_BREAKS = 48

  /** 承認に回す本文の長さの上限。申請の本文に入らない訂正は、承認を受けられないので断る。 */
  private static readonly MAX_PAYLOAD_LENGTH = 10000

  readonly version
  readonly employeeId
  readonly timeZone
  readonly businessDate
  readonly status
  readonly startsAt
  readonly endsAt
  readonly breaks
  readonly pending

  constructor(props: Props) {
    this.version = props.version
    this.employeeId = props.employeeId
    this.timeZone = props.timeZone
    this.businessDate = props.businessDate
    this.status = props.status
    this.startsAt = props.startsAt
    this.endsAt = props.endsAt
    this.breaks = props.breaks
    this.pending = props.pending
    Object.freeze(this)
  }

  /** 最初の版。出勤の打刻か、打刻漏れの訂正の申請だけから始められる。 */
  static open(
    command: ShiftChangeValue,
    context: Readonly<{ employeeId: string; now: Date; zone: string }>,
  ) {
    if (command.expected_revision !== 0) {
      return null
    }

    const time = context.now.toISOString()

    const missing = new ShiftEntity({
      version: command,
      employeeId: context.employeeId,
      timeZone: context.zone,
      businessDate: calendarDate(command.correction?.starts_at ?? time, context.zone),
      status: "missing",
      startsAt: null,
      endsAt: null,
      breaks: [],
      pending: null,
    })

    if (command.action === "clock_in") {
      return missing.next(command, { startsAt: time, status: "working" })
    }

    return command.action === "correct" ? missing.request(command, time) : null
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 確定した実働のミリ秒。勤務中、打刻漏れ、無効の勤務には無い。 */
  get workedMs() {
    return this.status === "recorded" || this.status === "closed"
      ? (this.timeline?.workedMs ?? null)
      : null
  }

  /** 承認に回す本文。申請を待っていなければ無い。申請の前の時間と状態も載せ、判断する人が差を確かめられるようにする。 */
  get approvalPayload() {
    if (!this.pending) {
      return null
    }

    return {
      attendance_record: JSON.stringify({
        type: "shift",
        id: this.id,
        revision: this.revision,
        employee_id: this.employeeId,
        time_zone: this.timeZone,
        prior: {
          starts_at: this.startsAt,
          ends_at: this.endsAt,
          breaks: this.breaks,
          status: this.status,
        },
        request: this.pending,
        reason: this.version.reason,
      }),
    }
  }

  /** 次の版。承認の反映では、この申請の版に結び付いた承認を確かめる。認められない遷移なら null。 */
  change(
    command: ShiftChangeValue,
    context: Readonly<{ employeeId: string; now: Date; approval: ApprovedSubmission | null }>,
  ) {
    if (
      command.id !== this.id ||
      context.employeeId !== this.employeeId ||
      command.expected_revision !== this.revision ||
      this.status === "void"
    ) {
      return null
    }

    if (this.pending) {
      return this.settle(command, context.approval)
    }

    const time = context.now.toISOString()

    if (command.action === "correct" || command.action === "close" || command.action === "void") {
      return this.request(command, time)
    }

    return this.punch(command, time)
  }

  /** 待っている申請を、承認の反映か取り下げで終える。 */
  private settle(command: ShiftChangeValue, approval: ApprovedSubmission | null) {
    if (command.action === "withdraw") {
      return this.next(command, {
        status: this.status === "missing" ? "void" : this.status,
        pending: null,
      })
    }

    const payload = this.approvalPayload

    if (
      command.action !== "apply" ||
      !payload ||
      !approval?.matches(command.application_number, payload)
    ) {
      return null
    }

    if (this.pending?.action === "void") {
      return this.next(command, { status: "void", pending: null })
    }

    const timeline = this.pending?.timeline

    if (!timeline || timeline.workedMs === null) {
      return null
    }

    return this.next(command, {
      startsAt: timeline.starts_at,
      endsAt: timeline.ends_at,
      breaks: [...timeline.breaks],
      status: "closed",
      businessDate: calendarDate(timeline.starts_at, this.timeZone),
      pending: null,
    })
  }

  /** 訂正、締め、無効を申請する。 */
  private request(command: ShiftChangeValue, time: string) {
    if (command.action === "void") {
      return this.pend(command, { action: "void", timeline: null })
    }

    if (command.action !== "correct" && command.action !== "close") {
      return null
    }

    if (command.action === "close" && this.status !== "recorded") {
      return null
    }

    const timeline = command.correction ?? this.timeline

    if (!timeline || timeline.ends_at > time || timeline.workedMs === null) {
      return null
    }

    return this.pend(command, { action: command.action, timeline })
  }

  private pend(command: ShiftChangeValue, pending: NonNullable<Props["pending"]>) {
    const next = this.next(command, { pending })

    return JSON.stringify(next.approvalPayload).length > ShiftEntity.MAX_PAYLOAD_LENGTH
      ? null
      : next
  }

  /** 休憩と退勤の打刻。前の打刻より後の時刻だけを足す。 */
  private punch(command: ShiftChangeValue, time: string) {
    const last = this.breaks.at(-1)

    if (command.action === "break_start" && this.status === "working" && this.startsAt) {
      return time <= (last?.end ?? this.startsAt) ||
        this.breaks.length >= ShiftEntity.MAX_PUNCHED_BREAKS
        ? null
        : this.next(command, {
            breaks: [...this.breaks, { start: time, end: null }],
            status: "break",
          })
    }

    if (command.action === "break_end" && this.status === "break") {
      return !last || last.end || time <= last.start
        ? null
        : this.next(command, {
            breaks: [...this.breaks.slice(0, -1), { start: last.start, end: time }],
            status: "working",
          })
    }

    if (command.action === "clock_out" && this.status === "working") {
      const next = this.next(command, { endsAt: time, status: "recorded" })

      return next.workedMs === null ? null : next
    }

    return null
  }

  private next(
    command: ShiftChangeValue,
    changed: Partial<Omit<Props, "version" | "employeeId" | "timeZone">>,
  ) {
    return new ShiftEntity({
      employeeId: this.employeeId,
      timeZone: this.timeZone,
      businessDate: this.businessDate,
      status: this.status,
      startsAt: this.startsAt,
      endsAt: this.endsAt,
      breaks: this.breaks,
      pending: this.pending,
      ...changed,
      version: command,
    })
  }

  /** 終わった勤務の時間。始まり、終わり、休憩の終わりのどれかが無ければ無い。 */
  private get timeline() {
    if (!this.startsAt || !this.endsAt) {
      return null
    }

    const breaks = this.breaks.flatMap((pause) =>
      pause.end === null ? [] : [{ start: pause.start, end: pause.end }],
    )

    return breaks.length === this.breaks.length
      ? new ShiftTimelineValue({ starts_at: this.startsAt, ends_at: this.endsAt, breaks })
      : null
  }
}
