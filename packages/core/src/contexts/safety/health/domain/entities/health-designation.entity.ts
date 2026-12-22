import {
  healthDesignationRules,
  type HealthDesignation,
  type HealthDesignationChange,
  type HealthDesignationStatus,
} from "@open-base/core/safety/health/lib/health-designation-rules"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { healthApprovalRules } from "@open-base/core/safety/health/lib/health-approval-rules"

export type HealthDesignationFailure =
  | "health_designation_human_required"
  | "health_designation_transition_invalid"
  | "health_designation_content_fixed"
  | "health_designation_acknowledgment_invalid"
  | "health_designation_acknowledger_mismatch"
  | "health_designation_approval_required"
  | "health_designation_approval_mismatch"

/** 書き込みの前に読む、指定の最新の版。 */
export type HealthDesignationState = Readonly<{
  designation: HealthDesignation
  revision: number
  recordedAt: string
  actorAccountId: string
}>

type Transition = Readonly<{
  from: ReadonlyArray<HealthDesignationStatus | null>
  to: HealthDesignationStatus | "unchanged"
}>

/** 変更の種類ごとの、前の状態と後の状態。受諾は状態を変えず、受諾した日だけを決める。 */
const TRANSITIONS: Readonly<Record<HealthDesignationChange["type"], Transition>> = {
  proposed: { from: [null], to: "proposed" },
  withdrawn: { from: ["proposed"], to: "withdrawn" },
  designated: { from: ["proposed"], to: "designated" },
  acknowledged: { from: ["designated"], to: "unchanged" },
  released: { from: ["designated"], to: "released" },
}

/** 担当者として健康の記録を読める指定か。指定を受けて本人が受諾し、まだ解除していない指定に限る。 */
export function isEffectiveHealthDesignation(
  designation: Pick<HealthDesignation, "status" | "acknowledged_on">,
) {
  return designation.status === "designated" && designation.acknowledged_on !== null
}

type Props = Readonly<{
  id: string
  baseRevision: number
  employeeId: string
  role: "occupational_physician" | "health_supervisor" | "personnel_staff" | "other_staff"
  scopes: ("checkup" | "interview" | "stress_check")[]
  status: "proposed" | "withdrawn" | "designated" | "released"
  acknowledgedOn: string | null
  change: HealthDesignationChange
  reason: string
}>

/**
 * 健康の情報の担当者の指定の版。案を書き、Systemの申請で案を書いた人とも代理とも異なる人の承認を受けて指定し、指定
 * された本人が受諾してはじめて担当者になる。解除は読める人を減らすだけなので承認を求めない。指定する従業員、立場、
 * 受け持つ範囲は最初の版から変えない。どの版も人の本人だけが記録する。
 */
export class HealthDesignationEntity {
  readonly id
  readonly baseRevision
  readonly employeeId
  readonly role
  readonly scopes
  readonly status
  readonly acknowledgedOn
  readonly change
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.employeeId = props.employeeId
    this.role = props.role
    this.scopes = props.scopes
    this.status = props.status
    this.acknowledgedOn = props.acknowledgedOn
    this.change = props.change
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    current: HealthDesignationState | null,
    input: HealthDesignation,
    context: Readonly<{
      today: string
      actorEmployeeId: string
      decidedByHuman: boolean
      approval: ApprovedSubmission | null
    }>,
  ): HealthDesignationEntity | HealthDesignationFailure {
    const next = Object.freeze(healthDesignationRules.healthDesignationSchema.parse(input))
    if (!context.decidedByHuman) return "health_designation_human_required"
    const previous = current?.designation ?? null
    const transition = TRANSITIONS[next.change.type]
    if (!transition.from.includes(previous?.status ?? null))
      return "health_designation_transition_invalid"
    const expected = transition.to === "unchanged" ? previous?.status : transition.to
    if (next.status !== expected) return "health_designation_transition_invalid"
    if (
      previous &&
      (previous.employee_id !== next.employee_id ||
        previous.role !== next.role ||
        JSON.stringify(previous.scopes) !== JSON.stringify(next.scopes))
    )
      return "health_designation_content_fixed"
    const acknowledging = next.change.type === "acknowledged"
    const acknowledgedOn = acknowledging ? context.today : (previous?.acknowledged_on ?? null)
    if (
      next.acknowledged_on !== acknowledgedOn ||
      (acknowledging && previous?.acknowledged_on !== null)
    )
      return "health_designation_acknowledgment_invalid"
    if (acknowledging && context.actorEmployeeId !== next.employee_id)
      return "health_designation_acknowledger_mismatch"
    if (next.change.type === "designated") {
      const payload =
        previous && current
          ? healthApprovalRules.healthApprovalPayloadOf(previous, current.revision)
          : null
      if (!context.approval || !payload) return "health_designation_approval_required"
      if (!context.approval.matches(next.change.application_number, payload))
        return "health_designation_approval_mismatch"
    }
    return new HealthDesignationEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      employeeId: next.employee_id,
      role: next.role,
      scopes: next.scopes,
      status: next.status,
      acknowledgedOn: next.acknowledged_on,
      change: next.change,
      reason: next.reason,
    })
  }
}
