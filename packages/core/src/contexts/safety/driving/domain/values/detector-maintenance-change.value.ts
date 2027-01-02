import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  detector_id: string
  performed_on: string
  performer_employee_id: string
  kind: "other" | "operation_check" | "negative_check" | "positive_check" | "repair" | "replacement"
  result: "working" | "not_working"
  note: string | null
  recorded_on: string
  status: "voided" | "recorded"
  reason: string | null
}>

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date()

const text = (max: number) => z.string().trim().min(1).max(max)

/**
 * 検知器を常時有効に保持するための点検と手入れ（施行規則9条の10第7号）。電源や損傷の確認、酒気を帯びていない人が
 * 使って反応しないことの確認、アルコールを含む液体などで反応することの確認、修理、交換、その他。
 */
const DETECTOR_MAINTENANCE_KINDS = [
  "operation_check",
  "negative_check",
  "positive_check",
  "repair",
  "replacement",
  "other",
] as const

const schema = z.strictObject({
  id,
  expected_revision: revision,
  detector_id: id,
  performed_on: date,
  performer_employee_id: z.string().regex(/^\S{1,128}$/),
  kind: z.enum(DETECTOR_MAINTENANCE_KINDS),
  result: z.enum(["working", "not_working"]),
  note: text(1000).nullable(),
  recorded_on: date,
  status: z.enum(["recorded", "voided"]),
  reason: text(1000).nullable(),
})

/**
 * 検知器の点検と手入れの版。行った日、行った従業員、種類、結果（動いた、動かなかった）を書いたまま持つ。検知器は最初の
 * 版から変えない。
 */
export class DetectorMaintenanceChangeValue {
  readonly id
  readonly expected_revision
  readonly detector_id
  readonly performed_on
  readonly performer_employee_id
  readonly kind
  readonly result
  readonly note
  readonly recorded_on
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.detector_id = value.detector_id
    this.performed_on = value.performed_on
    this.performer_employee_id = value.performer_employee_id
    this.kind = value.kind
    this.result = value.result
    this.note = value.note
    this.recorded_on = value.recorded_on
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }
}
