import { BookingEntity } from "@open-base/core/asset/booking/domain/entities/booking.entity"
import {
  bookingCommandSchema,
  type BookingCommand,
} from "@open-base/core/asset/booking/domain/booking-command"
import type { BookingRepository } from "@open-base/core/asset/booking/infrastructure/repositories/booking.repository"

export async function saveBooking(
  repository: BookingRepository,
  input: BookingCommand,
  key: string,
  employeeId: string,
  now: Date,
  available: (id: string) => D1PreparedStatement,
) {
  const command = bookingCommandSchema.parse(input)
  const { original, replay } = await repository.load(command.id, key)
  if (replay) {
    const { reserved_by, ...stored } = replay.snapshot
    return reserved_by === employeeId && JSON.stringify(stored) === JSON.stringify(command)
      ? { id: stored.id, revision: replay.revision }
      : "idempotency_key_reused"
  }
  const entity = BookingEntity.change(original, command, employeeId, now)
  if (!entity) return "booking_unavailable"
  return repository.save(
    entity,
    key,
    command.status === "reserved" ? [available(command.facility_id)] : [],
  )
}
