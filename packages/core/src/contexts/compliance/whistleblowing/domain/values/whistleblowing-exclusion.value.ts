import { z } from "zod"
import { whistleblowingFieldsRules } from "@open-base/core/compliance/whistleblowing/lib/whistleblowing-fields-rules"

export type WhistleblowingExclusion = Props

type Props = Readonly<{
  id: string
  expected_revision: number
  report_id: string
  employee_id: string
  basis: "recorded" | "self_declared"
  status: "excluded" | "lifted"
  reason: string
}>

export class WhistleblowingExclusionValue {
  readonly id
  readonly expected_revision
  readonly report_id
  readonly employee_id
  readonly basis
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = WhistleblowingExclusionValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.report_id = value.report_id
    this.employee_id = value.employee_id
    this.basis = value.basis
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }

  /**
   * 利益相反による除外の根拠。担当者が自分を外すと申し出た（`self_declared`）か、ほかの担当者が記録した（`recorded`）か。
   * 最初の版で決まり、後の版で変えない。
   */
  static readonly WHISTLEBLOWING_EXCLUSION_BASES = ["self_declared", "recorded"] as const

  /**
   * 通報ごとに担当者を外す記録の版（指針の第4の1(4)、事案に関係する者を関与させない措置）。外された担当者はその通報を
   * 読み書きできない。最初の版は `excluded` で、二つ目の版の `lifted` で外したことを取り消す。本人が申し出た除外は
   * 取り消せず、取り消すのは外された本人でない担当者だけ。理由は担当者だけが読み、通報の監査には残さない。
   */
  static readonly schema = z.strictObject({
    id: whistleblowingFieldsRules.id,
    expected_revision: whistleblowingFieldsRules.revision,
    report_id: whistleblowingFieldsRules.id,
    employee_id: whistleblowingFieldsRules.id,
    basis: z.enum(WhistleblowingExclusionValue.WHISTLEBLOWING_EXCLUSION_BASES),
    status: z.enum(["excluded", "lifted"]),
    reason: whistleblowingFieldsRules.text(1000),
  })
}
