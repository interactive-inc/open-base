import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  facility_id: string
  starts_at: string
  ends_at: string
  status: "cancelled" | "reserved"
  reason?: string | undefined
}>

/** 利用者が送る予約の一つの版。予約中か取消を `status` で区別する。 */
export class BookingChangeValue {
  private static readonly instant = z.iso
    .datetime({ precision: 3 })
    .refine((value) => new Date(value).toISOString() === value)

  private static readonly schema = z.strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().nonnegative().max(2147483646),
    facility_id: z.uuid().lowercase(),
    starts_at: BookingChangeValue.instant,
    ends_at: BookingChangeValue.instant,
    status: z.enum(["reserved", "cancelled"]),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(300).optional(),
  })

  readonly id
  readonly expected_revision
  readonly facility_id
  readonly starts_at
  readonly ends_at
  readonly status
  readonly reason?

  constructor(props: Props) {
    const change = BookingChangeValue.schema.parse(props)

    this.id = change.id
    this.expected_revision = change.expected_revision
    this.facility_id = change.facility_id
    this.starts_at = change.starts_at
    this.ends_at = change.ends_at
    this.status = change.status
    this.reason = change.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 終わりが始まりより後か。 */
  get hasDuration() {
    return this.ends_at > this.starts_at
  }
}
