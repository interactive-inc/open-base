import { ConflictError } from "@open-base/core/lib/errors"
import type { BookingRepository } from "@open-base/core/asset/booking/infrastructure/repositories/booking.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { IsFacilityAvailable } from "@open-base/core/asset/equipment/interface/queries/is-facility-available"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { BookingEntity } from "@open-base/core/asset/booking/domain/entities/booking.entity"

type Deps = Readonly<{
  bookingRepository: BookingRepository
  isFacilityAvailable: IsFacilityAvailable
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

/**
 * 施設の予約の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。予約中の版は、施設が予約を
 * 受けられる状態かを確かめる。ほかの予約との重なりは、保存と同時にtriggerが確かめる。
 */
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

    const booking = BookingEntity.change(
      original,
      omitKeys(props, ["key", "employeeId", "now"]),
      props.employeeId,
      props.now,
    )

    if (!booking) {
      return new ConflictError("booking_unavailable")
    }

    if (
      booking.status === "reserved" &&
      !(await this.deps.isFacilityAvailable.execute({ id: booking.facilityId }))
    ) {
      return new ConflictError("booking_facility_unavailable")
    }

    return this.deps.bookingRepository.save(booking, props.key)
  }
}
