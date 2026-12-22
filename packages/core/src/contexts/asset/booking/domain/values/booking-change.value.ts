import { bookingChange } from "@open-base/core/asset/booking/lib/booking-constraints"

type Props = Readonly<{
  id: string
  expected_revision: number
  facility_id: string
  starts_at: string
  ends_at: string
  status: "cancelled" | "reserved"
  reason?: string | undefined
}>

export class BookingChangeValue {
  readonly id
  readonly expected_revision
  readonly facility_id
  readonly starts_at
  readonly ends_at
  readonly status
  readonly reason?

  constructor(props: Props) {
    const change = bookingChange.parse(props)

    this.id = change.id
    this.expected_revision = change.expected_revision
    this.facility_id = change.facility_id
    this.starts_at = change.starts_at
    this.ends_at = change.ends_at
    this.status = change.status
    this.reason = change.reason
    Object.freeze(this)
  }
}
