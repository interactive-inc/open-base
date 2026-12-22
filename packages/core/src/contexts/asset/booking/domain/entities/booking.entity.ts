import { BookingChangeValue } from "@open-base/core/asset/booking/domain/values/booking-change.value"
import { bookingChange } from "@open-base/core/asset/booking/lib/booking-constraints"
import { z } from "zod"

export const bookingSnapshotSchema = bookingChange.extend({
  reserved_by: z.uuid(),
})
export type BookingSnapshot = z.infer<typeof bookingSnapshotSchema>

type Props = Readonly<{
  id: string
  expectedRevision: number
  facilityId: string
  startsAt: string
  endsAt: string
  status: "cancelled" | "reserved"
  reservedBy: string
  reason: string | undefined
}>

/**
 * 施設の予約。新しい予約は未来に始まる予約中の版で始める。予約は危険度の低い記録なので、予約した本人は開始の後も
 * 施設、時刻、取消と予約のし直しを版で直せる。終了は開始より後。重なりは保存と同じ文でtriggerが確かめる。
 */
export class BookingEntity {
  readonly id
  readonly expectedRevision
  readonly facilityId
  readonly startsAt
  readonly endsAt
  readonly status
  readonly reservedBy
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.facilityId = props.facilityId
    this.startsAt = props.startsAt
    this.endsAt = props.endsAt
    this.status = props.status
    this.reservedBy = props.reservedBy
    this.reason = props.reason
    Object.freeze(this)
  }
  static change(
    previous: BookingSnapshot | null,
    input: BookingChangeValue,
    employeeId: string,
    now: Date,
  ) {
    const command = new BookingChangeValue(input)

    if (command.ends_at <= command.starts_at) {
      return null
    }

    if (!previous) {
      if (
        command.expected_revision !== 0 ||
        command.status !== "reserved" ||
        command.starts_at <= now.toISOString()
      ) {
        return null
      }
    } else if (
      previous.id !== command.id ||
      previous.reserved_by !== employeeId ||
      previous.expected_revision + 1 !== command.expected_revision
    ) {
      return null
    }

    const fields: Readonly<BookingSnapshot> = Object.freeze({
      id: command.id,
      expected_revision: command.expected_revision,
      facility_id: command.facility_id,
      starts_at: command.starts_at,
      ends_at: command.ends_at,
      status: command.status,
      ...(command.reason === undefined ? {} : { reason: command.reason }),
      reserved_by: employeeId,
    })

    return new BookingEntity({
      id: fields.id,
      expectedRevision: fields.expected_revision,
      facilityId: fields.facility_id,
      startsAt: fields.starts_at,
      endsAt: fields.ends_at,
      status: fields.status,
      reservedBy: fields.reserved_by,
      reason: fields.reason,
    })
  }
}
