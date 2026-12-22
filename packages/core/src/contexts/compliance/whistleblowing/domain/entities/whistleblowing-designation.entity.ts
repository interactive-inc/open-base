import {
  whistleblowingDesignationRules,
  type WhistleblowingDesignation,
  type WhistleblowingDesignationChange,
  type WhistleblowingDesignationStatus,
} from "@open-base/core/compliance/whistleblowing/lib/whistleblowing-designation-rules"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { whistleblowingApprovalRules } from "@open-base/core/compliance/whistleblowing/lib/whistleblowing-approval-rules"

export type WhistleblowingDesignationFailure =
  | "whistleblowing_designation_human_required"
  | "whistleblowing_designation_transition_invalid"
  | "whistleblowing_designation_content_fixed"
  | "whistleblowing_designation_acknowledgment_invalid"
  | "whistleblowing_designation_acknowledger_mismatch"
  | "whistleblowing_designation_approval_required"
  | "whistleblowing_designation_approval_mismatch"

/** 書き込みの前に読む、指定の最新の版。 */
export type WhistleblowingDesignationState = Readonly<{
  designation: WhistleblowingDesignation
  revision: number
  recordedAt: string
  actorAccountId: string
}>

type Transition = Readonly<{
  from: ReadonlyArray<WhistleblowingDesignationStatus | null>
  to: WhistleblowingDesignationStatus | "unchanged"
}>

/** 変更の種類ごとの、前の状態と後の状態。受諾は状態を変えず、受諾した日だけを決める。 */
const TRANSITIONS: Readonly<Record<WhistleblowingDesignationChange["type"], Transition>> = {
  proposed: { from: [null], to: "proposed" },
  withdrawn: { from: ["proposed"], to: "withdrawn" },
  designated: { from: ["proposed"], to: "designated" },
  acknowledged: { from: ["designated"], to: "unchanged" },
  release_proposed: { from: ["designated"], to: "release_proposed" },
  release_withdrawn: { from: ["release_proposed"], to: "designated" },
  released: { from: ["release_proposed"], to: "released" },
}

/** 担当者として通報の中身を読める指定か。指定を受けて本人が受諾し、まだ解除していない指定に限る。 */
export function isEffectiveDesignation(
  designation: Pick<WhistleblowingDesignation, "status" | "acknowledged_on">,
) {
  return (
    (designation.status === "designated" || designation.status === "release_proposed") &&
    designation.acknowledged_on !== null
  )
}
type WhistleblowingDesignationKinds = (
  | "public_interest"
  | "power_harassment"
  | "sexual_harassment"
  | "maternity_harassment"
  | "customer_harassment"
  | "other"
)[]

type Props = Readonly<{
  id: string
  baseRevision: number
  employeeId: string
  kinds: WhistleblowingDesignationKinds
  status: "proposed" | "withdrawn" | "designated" | "release_proposed" | "released"
  acknowledgedOn: string | null
  change: WhistleblowingDesignationChange
  reason: string
}>

/**
 * 担当者の指定の版。案を書き、Systemの申請で案を書いた人とも代理とも異なる人の承認を受けて指定し、指定された本人が
 * 受諾してはじめて担当者になる（指針の第3の2）。解除も案と承認で行う。指定する従業員と受け持つ種類は最初の版から
 * 変えない。どの版も人の本人だけが記録する。
 */
export class WhistleblowingDesignationEntity {
  readonly id
  readonly baseRevision
  readonly employeeId
  readonly kinds
  readonly status
  readonly acknowledgedOn
  readonly change
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.employeeId = props.employeeId
    this.kinds = props.kinds
    this.status = props.status
    this.acknowledgedOn = props.acknowledgedOn
    this.change = props.change
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    current: WhistleblowingDesignationState | null,
    input: WhistleblowingDesignation,
    context: Readonly<{
      today: string
      actorEmployeeId: string
      decidedByHuman: boolean
      approval: ApprovedSubmission | null
    }>,
  ): WhistleblowingDesignationEntity | WhistleblowingDesignationFailure {
    const next = Object.freeze(
      whistleblowingDesignationRules.whistleblowingDesignationSchema.parse(input),
    )
    if (!context.decidedByHuman) return "whistleblowing_designation_human_required"
    const previous = current?.designation ?? null
    const transition = TRANSITIONS[next.change.type]
    if (!transition.from.includes(previous?.status ?? null))
      return "whistleblowing_designation_transition_invalid"
    const expected = transition.to === "unchanged" ? previous?.status : transition.to
    if (next.status !== expected) return "whistleblowing_designation_transition_invalid"
    if (
      previous &&
      (previous.employee_id !== next.employee_id ||
        JSON.stringify(previous.kinds) !== JSON.stringify(next.kinds))
    )
      return "whistleblowing_designation_content_fixed"
    const acknowledging = next.change.type === "acknowledged"
    const acknowledgedOn = acknowledging ? context.today : (previous?.acknowledged_on ?? null)
    if (
      next.acknowledged_on !== acknowledgedOn ||
      (acknowledging && previous?.acknowledged_on !== null)
    )
      return "whistleblowing_designation_acknowledgment_invalid"
    if (next.change.type === "acknowledged" && context.actorEmployeeId !== next.employee_id)
      return "whistleblowing_designation_acknowledger_mismatch"
    if (next.change.type === "designated" || next.change.type === "released") {
      const payload =
        previous && current
          ? whistleblowingApprovalRules.whistleblowingApprovalPayloadOf(previous, current.revision)
          : null
      if (!context.approval || !payload) return "whistleblowing_designation_approval_required"
      if (!context.approval.matches(next.change.application_number, payload))
        return "whistleblowing_designation_approval_mismatch"
    }
    return new WhistleblowingDesignationEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      employeeId: next.employee_id,
      kinds: next.kinds,
      status: next.status,
      acknowledgedOn: next.acknowledged_on,
      change: next.change,
      reason: next.reason,
    })
  }
}
