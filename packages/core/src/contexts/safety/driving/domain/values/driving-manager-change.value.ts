import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  role: "manager" | "deputy"
  employee_id: string
  home_base: string
  starts_on: string
  ends_on: string | null
  appointment_notice: { notified_on: string; reference: string } | null
  dismissal_notice: { notified_on: string; reference: string } | null
  status: "designated" | "voided"
  reason: string | null
}>

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date()

const text = (max: number) => z.string().trim().min(1).max(max)

const reference = text(200)

/** 安全運転管理者（道路交通法74条の3第1項）と副安全運転管理者（同4項）。 */
const DRIVING_MANAGER_ROLES = ["manager", "deputy"] as const

const schema = z
  .strictObject({
    id,
    expected_revision: revision,
    role: z.enum(DRIVING_MANAGER_ROLES),
    employee_id: z.string().regex(/^\S{1,128}$/),
    home_base: text(200),
    starts_on: date,
    ends_on: date.nullable(),
    appointment_notice: z
      .strictObject({
        notified_on: date,
        reference,
      })
      .nullable(),
    dismissal_notice: z
      .strictObject({
        notified_on: date,
        reference,
      })
      .nullable(),
    status: z.enum(["designated", "voided"]),
    reason: text(1000).nullable(),
  })
  .refine((value) => value.ends_on === null || value.starts_on <= value.ends_on, {
    message: "ends before start",
    path: ["ends_on"],
  })
  .refine((value) => value.dismissal_notice === null || value.ends_on !== null, {
    message: "dismissal notice without end",
    path: ["dismissal_notice"],
  })

/**
 * 安全運転管理者か副安全運転管理者の選任の版。従業員はCompanyの従業員の識別子で指し、使用の本拠を書いたまま持つ。
 * 年齢と経験の要件（施行規則9条の9）と、台数から選任が要るか（9条の8、9条の11）は判定しない。公安委員会への届出
 * （74条の3第5項）は出した日と参照だけを持つ。役割、従業員、使用の本拠は最初の版から変えない。解任は `ends_on` の
 * 版で残し、誤って記録した選任は `voided` の版で取り消す。
 */
export class DrivingManagerChangeValue {
  readonly id
  readonly expected_revision
  readonly role
  readonly employee_id
  readonly home_base
  readonly starts_on
  readonly ends_on
  readonly appointment_notice
  readonly dismissal_notice
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.role = value.role
    this.employee_id = value.employee_id
    this.home_base = value.home_base
    this.starts_on = value.starts_on
    this.ends_on = value.ends_on
    this.appointment_notice = value.appointment_notice
    this.dismissal_notice = value.dismissal_notice
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }
}
