import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  driver_employee_id: string
  vehicle_id: string
  duty?: Readonly<{ from: string; to: string }>
  started_at: string
  ended_at: string
  distance_km: number | null
  note: string | null
  recorded_on: string
  status: "voided" | "recorded"
  reason: string | null
}>

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date()

const instant = z.iso.datetime({ offset: true })

const text = (max: number) => z.string().trim().min(1).max(max)

const schema = z
  .strictObject({
    id,
    expected_revision: revision,
    driver_employee_id: z.string().regex(/^\S{1,128}$/),
    vehicle_id: id,
    duty: z.strictObject({ from: instant, to: instant }).optional(),
    started_at: instant,
    ended_at: instant,
    distance_km: z.number().min(0).max(100000).nullable(),
    note: text(2000).nullable(),
    recorded_on: date,
    status: z.enum(["recorded", "voided"]),
    reason: text(1000).nullable(),
  })
  .refine(
    (value) =>
      Date.parse(value.started_at) < Date.parse(value.ended_at) &&
      (!value.duty ||
        (Date.parse(value.duty.from) <= Date.parse(value.started_at) &&
          Date.parse(value.ended_at) <= Date.parse(value.duty.to))),
    {
      message: "ends before start",
      path: ["ended_at"],
    },
  )

/**
 * 運転の日誌の一件（施行規則9条の10第8号）。運転者、車両、運転の開始と終了の日時、運転した距離を書いたまま持つ。
 * 距離は書かれたときだけ持つ。運転者は最初の版から変えない。
 */
export class DrivingLogChangeValue {
  readonly id
  readonly expected_revision
  readonly driver_employee_id
  readonly vehicle_id
  readonly duty
  readonly started_at
  readonly ended_at
  readonly distance_km
  readonly note
  readonly recorded_on
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.driver_employee_id = value.driver_employee_id
    this.vehicle_id = value.vehicle_id
    this.duty = value.duty
    this.started_at = value.started_at
    this.ended_at = value.ended_at
    this.distance_km = value.distance_km
    this.note = value.note
    this.recorded_on = value.recorded_on
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }
}
