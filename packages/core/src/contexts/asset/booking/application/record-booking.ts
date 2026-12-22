import { ConflictError } from "@open-base/core/lib/errors"
import type { BookingRepository } from "@open-base/core/asset/booking/infrastructure/repositories/booking.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import { BookingEntity } from "@open-base/core/asset/booking/domain/entities/booking.entity"

type Deps = Readonly<{
  available: (id: string) => WriteEffect
  bookingRepository: BookingRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  facility_id: string
  starts_at: string
  ends_at: string
  status: "cancelled" | "reserved"
  reason?: string | undefined
  key: string
  employeeId: string
  now: Date
}>

export class RecordBooking {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.bookingRepository.load(props.id, props.key)
    const original = loaded.original
    const replay = loaded.replay
    if (replay) {
      const reserved_by = replay.snapshot.reserved_by
      const stored = omitKeys(replay.snapshot, ["reserved_by"])
      return reserved_by === props.employeeId &&
        sameJson(stored, omitKeys(props, ["key", "employeeId", "now"]))
        ? { id: stored.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }
    const entity = BookingEntity.change(
      original,
      omitKeys(props, ["key", "employeeId", "now"]),
      props.employeeId,
      props.now,
    )
    if (!entity) return new ConflictError("booking_unavailable")
    return this.deps.bookingRepository.save(
      entity,
      props.key,
      props.status === "reserved" ? [this.deps.available(props.facility_id)] : [],
    )
  }
}
