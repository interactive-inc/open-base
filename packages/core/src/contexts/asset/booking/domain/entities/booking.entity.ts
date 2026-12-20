import { z } from "zod"
import {
  bookingCommandSchema,
  type BookingCommand,
} from "@open-base/core/asset/booking/domain/booking-command"

export const bookingSnapshotSchema = bookingCommandSchema.extend({ reserved_by: z.uuid() })
export type BookingSnapshot = z.infer<typeof bookingSnapshotSchema>

/**
 * 施設の予約。新しい予約は未来に始まる予約中の版で始める。予約は危険度の低い記録なので、予約した本人は開始の後も
 * 施設、時刻、取消と予約のし直しを版で直せる。終了は開始より後。重なりは保存と同じ文でtriggerが確かめる。
 */
export class BookingEntity {
  private constructor(readonly snapshot: Readonly<BookingSnapshot>) {}
  static change(
    previous: BookingSnapshot | null,
    input: BookingCommand,
    employeeId: string,
    now: Date,
  ) {
    const command = bookingCommandSchema.parse(input)
    if (command.ends_at <= command.starts_at) return null
    if (!previous) {
      if (
        command.expected_revision !== 0 ||
        command.status !== "reserved" ||
        command.starts_at <= now.toISOString()
      )
        return null
    } else if (
      previous.id !== command.id ||
      previous.reserved_by !== employeeId ||
      previous.expected_revision + 1 !== command.expected_revision
    )
      return null
    return new BookingEntity(Object.freeze({ ...command, reserved_by: employeeId }))
  }
}
