import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  driver_employee_id: string
  vehicle_id: string
  started_at: string
  ended_at: string
  distance_km: number | null
  note: string | null
  recorded_on: string
  status: "voided" | "recorded"
  reason: string | null
}>

export class DrivingLogChangeValue {
  readonly id
  readonly expected_revision
  readonly driver_employee_id
  readonly vehicle_id
  readonly started_at
  readonly ended_at
  readonly distance_km
  readonly note
  readonly recorded_on
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = DrivingLogChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.driver_employee_id = value.driver_employee_id
    this.vehicle_id = value.vehicle_id
    this.started_at = value.started_at
    this.ended_at = value.ended_at
    this.distance_km = value.distance_km
    this.note = value.note
    this.recorded_on = value.recorded_on
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }

  private static readonly id = z.uuid().lowercase()

  private static readonly revision = z.number().int().min(0).max(2147483646)

  private static readonly date = z.iso.date()

  private static readonly instant = z.iso.datetime({ offset: true })

  private static readonly text = (max: number) => z.string().trim().min(1).max(max)

  /**
   * 運転の日誌の一件（施行規則9条の10第8号）。運転者、車両、運転の開始と終了の日時、運転した距離を書いたまま持つ。
   * 距離は書かれたときだけ持つ。運転者は最初の版から変えない。
   */
  static readonly schema = z
    .strictObject({
      id: DrivingLogChangeValue.id,
      expected_revision: DrivingLogChangeValue.revision,
      driver_employee_id: DrivingLogChangeValue.id,
      vehicle_id: DrivingLogChangeValue.id,
      started_at: DrivingLogChangeValue.instant,
      ended_at: DrivingLogChangeValue.instant,
      distance_km: z.number().min(0).max(100000).nullable(),
      note: DrivingLogChangeValue.text(2000).nullable(),
      recorded_on: DrivingLogChangeValue.date,
      status: z.enum(["recorded", "voided"]),
      reason: DrivingLogChangeValue.text(1000).nullable(),
    })
    .refine((value) => Date.parse(value.started_at) < Date.parse(value.ended_at), {
      message: "ends before start",
      path: ["ended_at"],
    })
}
