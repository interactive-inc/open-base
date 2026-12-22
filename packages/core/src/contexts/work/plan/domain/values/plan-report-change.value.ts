import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  phase_id: string
  reported_on: string
  minutes: number
  work: string
  issues: string
  action: "void" | "record" | "correct"
  reason: string
}>

export class PlanReportChangeValue {
  readonly id
  readonly expected_revision
  readonly phase_id
  readonly reported_on
  readonly minutes
  readonly work
  readonly issues
  readonly action
  readonly reason

  constructor(props: Props) {
    const value = PlanReportChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.phase_id = value.phase_id
    this.reported_on = value.reported_on
    this.minutes = value.minutes
    this.work = value.work
    this.issues = value.issues
    this.action = value.action
    this.reason = value.reason
    Object.freeze(this)
  }

  private static readonly date = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")

  private static readonly id = z.uuid().lowercase()

  private static readonly expectedRevision = z.number().int().min(0).max(2147483646)

  private static readonly reason = z.string().trim().min(1).max(1000)

  /** 一日の作業報告に書ける時間の上限（分）。 */
  static readonly MAX_PLAN_REPORT_MINUTES = 1440

  /**
   * 担当者の日々の作業報告の一つの版。記録（record）、訂正（correct）、取消（void）を `action` で区別する。
   * 工程と報告の日は記録した後に変えない。時間は分の整数で、案件の工数には数えない。
   */
  static readonly schema = z.strictObject({
    id: PlanReportChangeValue.id,
    expected_revision: PlanReportChangeValue.expectedRevision,
    /** 報告する工程。記録した後は変えない。 */
    phase_id: PlanReportChangeValue.id,
    /** 作業した日。記録した後は変えない。 */
    reported_on: PlanReportChangeValue.date,
    /** 作業した時間（分）。勤務時間の記録にも、案件の工数にもしない。 */
    minutes: z.number().int().min(0).max(PlanReportChangeValue.MAX_PLAN_REPORT_MINUTES),
    /** 作業の内容。 */
    work: z.string().trim().min(1).max(3000),
    /** 課題。無ければ空にする。 */
    issues: z.string().trim().max(3000),
    action: z.enum(["record", "correct", "void"]),
    reason: PlanReportChangeValue.reason,
  })
}
