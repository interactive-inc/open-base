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
    const value = DrivingManagerChangeValue.schema.parse(props)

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

  private static readonly id = z.uuid().lowercase()

  private static readonly revision = z.number().int().min(0).max(2147483646)

  private static readonly date = z.iso.date()

  private static readonly text = (max: number) => z.string().trim().min(1).max(max)

  private static readonly reference = DrivingManagerChangeValue.text(200)

  /** 安全運転管理者（道路交通法74条の3第1項）と副安全運転管理者（同4項）。 */
  static readonly DRIVING_MANAGER_ROLES = ["manager", "deputy"] as const

  /**
   * 安全運転管理者か副安全運転管理者の選任の版。従業員はCompanyの従業員の識別子で指し、使用の本拠を書いたまま持つ。
   * 年齢と経験の要件（施行規則9条の9）と、台数から選任が要るか（9条の8、9条の11）は判定しない。公安委員会への届出
   * （74条の3第5項）は出した日と参照だけを持つ。役割、従業員、使用の本拠は最初の版から変えない。解任は `ends_on` の
   * 版で残し、誤って記録した選任は `voided` の版で取り消す。
   */
  static readonly schema = z
    .strictObject({
      id: DrivingManagerChangeValue.id,
      expected_revision: DrivingManagerChangeValue.revision,
      role: z.enum(DrivingManagerChangeValue.DRIVING_MANAGER_ROLES),
      employee_id: DrivingManagerChangeValue.id,
      home_base: DrivingManagerChangeValue.text(200),
      starts_on: DrivingManagerChangeValue.date,
      ends_on: DrivingManagerChangeValue.date.nullable(),
      appointment_notice: z
        .strictObject({
          notified_on: DrivingManagerChangeValue.date,
          reference: DrivingManagerChangeValue.reference,
        })
        .nullable(),
      dismissal_notice: z
        .strictObject({
          notified_on: DrivingManagerChangeValue.date,
          reference: DrivingManagerChangeValue.reference,
        })
        .nullable(),
      status: z.enum(["designated", "voided"]),
      reason: DrivingManagerChangeValue.text(1000).nullable(),
    })
    .refine((value) => value.ends_on === null || value.starts_on <= value.ends_on, {
      message: "ends before start",
      path: ["ends_on"],
    })
    .refine((value) => value.dismissal_notice === null || value.ends_on !== null, {
      message: "dismissal notice without end",
      path: ["dismissal_notice"],
    })
}
