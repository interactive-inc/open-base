import type { LeaveChangeValue } from "@open-base/core/attendance/leave/domain/values/leave-change.value"
import { calendarDate } from "@open-base/core/lib/utils"

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: LeaveChangeValue
  employeeId: string
  /** 最初の届出で使った時間帯。業務日はこの時間帯で決め、後の版でも変えない。 */
  timeZone: string
}>

/** 休暇の版。取得と訂正は期間が過ぎてから記録し、取り消した休暇には版を足さない。 */
export class LeaveEntity {
  readonly version
  readonly employeeId
  readonly timeZone

  constructor(props: Props) {
    this.version = props.version
    this.employeeId = props.employeeId
    this.timeZone = props.timeZone
    Object.freeze(this)
  }

  /** 最初の届出。届出でない版からは始められない。 */
  static open(command: LeaveChangeValue, context: Readonly<{ employeeId: string; zone: string }>) {
    if (command.expected_revision !== 0 || command.action !== "notify") {
      return null
    }

    return new LeaveEntity({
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
    if (this.version.action === "cancel") {
      return "cancelled"
    }

    return this.version.action === "take" || this.version.action === "correct"
      ? "taken"
      : "notified"
  }

  get businessDate() {
    return calendarDate(this.version.starts_at, this.timeZone)
  }

  /** 日数は期間が触れる暦日数まで。時間数は実際の経過時間まで。所定日数は別途照合する。 */
  get quantityFits() {
    const use = this.version.deduction

    if (!use) {
      return false
    }

    const end = Date.parse(this.version.ends_at)

    if (use.unit === "hour") {
      return use.amount * 3600000 <= end - Date.parse(this.version.starts_at)
    }

    const lastDay = calendarDate(new Date(end - 1).toISOString(), this.timeZone)

    return use.amount <= 1 + (Date.parse(lastDay) - Date.parse(this.businessDate)) / 86400000
  }

  /** 次の版。認められない遷移なら null。 */
  change(command: LeaveChangeValue, context: Readonly<{ employeeId: string; now: Date }>) {
    if (
      command.id !== this.id ||
      context.employeeId !== this.employeeId ||
      command.expected_revision !== this.revision ||
      command.category !== this.version.category ||
      !this.accepts(command)
    ) {
      return null
    }

    const next = new LeaveEntity({
      version: command,
      employeeId: this.employeeId,
      timeZone: this.timeZone,
    })

    return next.status === "taken" && command.ends_at > context.now.toISOString() ? null : next
  }

  private accepts(command: LeaveChangeValue) {
    if (this.status === "cancelled" || command.action === "notify") {
      return false
    }

    if (command.action === "correct") {
      return this.status === "taken" && (!this.version.deduction || !!command.deduction)
    }

    if (command.action === "reschedule") {
      return this.status === "notified"
    }

    if (!command.hasSamePeriod(this.version)) {
      return false
    }

    // 取得した休暇の取消は実績を消すので、根拠を残させる。
    return command.action === "take"
      ? this.status === "notified"
      : this.status === "notified" || !!command.reference
  }
}
