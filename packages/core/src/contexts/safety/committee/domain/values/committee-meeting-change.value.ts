import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  committee_id: string
  held_on: string
  recorded_on: string
  attendee_employee_ids: string[]
  opinions_and_measures: string
  important_matters: string | null
  minutes: { attachment_id: string; sha256: string } | null
  notice: { informed_on: string; method: "posting" | "document" | "electronic" } | null
  status: "voided" | "recorded"
  reason: string | null
}>

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date()

const sha256 = z.string().regex(/^[0-9a-f]{64}$/u, "sha256")

const text = (max: number) => z.string().trim().min(1).max(max)

/** 議事の概要を労働者に周知した方法（安衛則23条3項）。掲示か備え付け、書面の交付、電磁的記録と常時確認できる機器。 */
const COMMITTEE_NOTICE_METHODS = ["posting", "document", "electronic"] as const

const schema = z.strictObject({
  id,
  expected_revision: revision,
  committee_id: id,
  held_on: date,
  recorded_on: date,
  attendee_employee_ids: z
    .array(z.string().regex(/^\S{1,128}$/))
    .min(1)
    .max(100)
    .refine((values) => new Set(values).size === values.length, "duplicate"),
  opinions_and_measures: text(10000),
  important_matters: text(10000).nullable(),
  minutes: z.strictObject({ attachment_id: id, sha256 }).nullable(),
  notice: z
    .strictObject({
      informed_on: date,
      method: z.enum(COMMITTEE_NOTICE_METHODS),
    })
    .nullable(),
  status: z.enum(["recorded", "voided"]),
  reason: text(1000).nullable(),
})

/**
 * 委員会の開催と記録の版（安衛則23条4項）。委員会の意見とそれを踏まえて講じた措置の内容、その他の重要な議事、議事録の
 * 原本、議事の概要の周知を持つ。個人の健康の情報は書かない。委員会は最初の版から変えない。
 */
export class CommitteeMeetingChangeValue {
  readonly id
  readonly expected_revision
  readonly committee_id
  readonly held_on
  readonly recorded_on
  readonly attendee_employee_ids
  readonly opinions_and_measures
  readonly important_matters
  readonly minutes
  readonly notice
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.committee_id = value.committee_id
    this.held_on = value.held_on
    this.recorded_on = value.recorded_on
    this.attendee_employee_ids = value.attendee_employee_ids
    this.opinions_and_measures = value.opinions_and_measures
    this.important_matters = value.important_matters
    this.minutes = value.minutes
    this.notice = value.notice
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }
}
