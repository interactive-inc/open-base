import { z } from "zod"
import {
  bookingCommandSchema,
  type BookingCommand,
} from "@open-base/core/asset/booking/domain/booking-command"

export const bookingSnapshotSchema = bookingCommandSchema.extend({ reserved_by: z.uuid() })
export type BookingSnapshot = z.infer<typeof bookingSnapshotSchema>
export class BookingEntity {
  private constructor(readonly snapshot: Readonly<BookingSnapshot>) {}
  static change(
    previous: BookingSnapshot | null,
    input: BookingCommand,
    employeeId: string,
    now: Date,
  ) {
    const command = bookingCommandSchema.parse(input)
    if (command.starts_at <= now.toISOString() || command.ends_at <= command.starts_at) return null
    if (!previous) {
      if (command.expected_revision !== 0 || command.status !== "reserved") return null
    } else if (
      previous.id !== command.id ||
      previous.reserved_by !== employeeId ||
      previous.status !== "reserved" ||
      command.expected_revision !== 1 ||
      command.status !== "cancelled" ||
      previous.starts_at !== command.starts_at ||
      previous.ends_at !== command.ends_at ||
      previous.facility_id !== command.facility_id
    )
      return null
    return new BookingEntity(Object.freeze({ ...command, reserved_by: employeeId }))
  }
}
