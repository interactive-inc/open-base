import { ConflictError } from "@open-base/core/lib/errors"
import type { BookingRepository } from "@open-base/core/asset/booking/infrastructure/repositories/booking.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sameJson } from "@open-base/core/lib/utils"
import { BookingEntity } from "@open-base/core/asset/booking/domain/entities/booking.entity"
import { BookingChangeValue } from "@open-base/core/asset/booking/domain/values/booking-change.value"

type Deps = Readonly<{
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
  /** 施設があり、予約を受けられる状態か。予約中の版だけに使う。 */
  isFacilityAvailable: boolean
  facilityGuard?: Parameters<BookingRepository["save"]>[2]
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
    const command = new BookingChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      facility_id: props.facility_id,
      starts_at: props.starts_at,
      ends_at: props.ends_at,
      status: props.status,
      reason: props.reason,
    })

    const loaded = await this.deps.bookingRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.reservedBy === props.employeeId &&
        sameJson(loaded.replay.version, command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const booking = loaded.latest
      ? loaded.latest.change(command, { employeeId: props.employeeId })
      : BookingEntity.open(command, { employeeId: props.employeeId, now: props.now })

    if (!booking) {
      return new ConflictError("booking_unavailable")
    }

    if (props.status === "reserved" && !props.isFacilityAvailable) {
      return new ConflictError("booking_facility_unavailable")
    }

    return this.deps.bookingRepository.save(
      booking,
      props.key,
      props.status === "reserved" ? props.facilityGuard : undefined,
    )
  }
}
