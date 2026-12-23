import type { BookingChangeValue } from "@open-base/core/asset/booking/domain/values/booking-change.value"

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: BookingChangeValue
  /** 予約した従業員。版を足せるのは本人だけ。 */
  reservedBy: string
}>

/**
 * 施設の予約。新しい予約は未来に始まる予約中の版で始める。予約は危険度の低い記録なので、予約した本人は開始の後も
 * 施設、時刻、取消と予約のし直しを版で直せる。終了は開始より後。重なりは保存と同じ文でtriggerが確かめる。
 */
export class BookingEntity {
  readonly version
  readonly reservedBy

  constructor(props: Props) {
    this.version = props.version
    this.reservedBy = props.reservedBy
    Object.freeze(this)
  }

  /** 新しい予約。予約できない版なら null。 */
  static open(command: BookingChangeValue, context: Readonly<{ employeeId: string; now: Date }>) {
    if (
      !command.hasDuration ||
      command.expected_revision !== 0 ||
      command.status !== "reserved" ||
      command.starts_at <= context.now.toISOString()
    ) {
      return null
    }

    return new BookingEntity({ version: command, reservedBy: context.employeeId })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。本人の版でないか、読んだ版が最新でなければ null。 */
  change(command: BookingChangeValue, context: Readonly<{ employeeId: string }>) {
    if (
      !command.hasDuration ||
      command.id !== this.id ||
      command.expected_revision !== this.revision ||
      context.employeeId !== this.reservedBy
    ) {
      return null
    }

    return new BookingEntity({ version: command, reservedBy: this.reservedBy })
  }
}
