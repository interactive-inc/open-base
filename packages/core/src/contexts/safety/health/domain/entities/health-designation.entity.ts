import { ConflictError, ForbiddenError, type ApplicationError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { HealthDesignationValue } from "@open-base/core/safety/health/domain/values/health-designation.value"
import type { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"

type Transition = Readonly<{
  from: ReadonlyArray<HealthDesignationValue["status"] | null>
  to: HealthDesignationValue["status"] | "unchanged"
}>

/** 変更の種類ごとの、前の状態と後の状態。受諾は状態を変えず、受諾した日だけを決める。 */
const TRANSITIONS: Readonly<Record<HealthDesignationValue["change"]["type"], Transition>> = {
  proposed: { from: [null], to: "proposed" },
  withdrawn: { from: ["proposed"], to: "withdrawn" },
  designated: { from: ["proposed"], to: "designated" },
  acknowledged: { from: ["designated"], to: "unchanged" },
  released: { from: ["designated"], to: "released" },
}

/** 版を記録する日、人、確かめた承認。 */
type RecordContext = Readonly<{
  today: string
  actorEmployeeId: string
  decidedByHuman: boolean
  approval: ApprovedSubmission | null
}>

type Props = Readonly<{
  id: string
  baseRevision: number
  employeeId: string
  role: "occupational_physician" | "health_supervisor" | "personnel_staff" | "other_staff"
  scopes: ("checkup" | "interview" | "stress_check")[]
  status: "proposed" | "withdrawn" | "designated" | "released"
  acknowledgedOn: string | null
  change: HealthDesignationValue["change"]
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

  /** 確かめ終えた内容をそのまま持つ版。保存した版を読み戻すときにも使う。 */
  static from(command: HealthDesignationValue): HealthDesignationEntity {
    return new HealthDesignationEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      employeeId: command.employee_id,
      role: command.role,
      scopes: command.scopes,
      status: command.status,
      acknowledgedOn: command.acknowledged_on,
      change: command.change,
      reason: command.reason,
    })
  }

  /** 最初の版を記録する。最初の版は案に限る。 */
  static open(
    command: HealthDesignationValue,
    context: RecordContext,
  ): HealthDesignationEntity | ApplicationError {
    return HealthDesignationEntity.advance(null, command, context)
  }

  /** この版の次の版を記録する。 */
  revise(
    command: HealthDesignationValue,
    context: RecordContext,
  ): HealthDesignationEntity | ApplicationError {
    return HealthDesignationEntity.advance(this, command, context)
  }

  /** この版の番号。 */
  get revision() {
    return this.baseRevision + 1
  }

  /** 担当者として健康の記録を読める指定か。指定を受けて本人が受諾し、まだ解除していない指定に限る。 */
  get isEffective() {
    return this.status === "designated" && this.acknowledgedOn !== null
  }

  /**
   * 担当者の指定を判断する申請の本文。案の版のときだけ返し、それ以外は null。案を書いた版を指すので、判断する内容が一つに
   * 決まる。`health_terms` は判断の画面に出す要約で、指定する従業員、立場、受け持つ範囲だけを載せ、健康の記録は載せない。
   */
  get approvalPayload() {
    if (this.status !== "proposed") {
      return null
    }

    return {
      health_action: "designate" as const,
      health_designation_id: this.id,
      health_designation_revision: this.revision,
      health_terms: JSON.stringify({
        employee_id: this.employeeId,
        role: this.role,
        scopes: this.scopes,
      }),
    }
  }

  /** 同じ内容の要求か。冪等キーの再送を見分けるために使う。 */
  isSameAs(command: HealthDesignationValue) {
    return sameJson(this, HealthDesignationEntity.from(command))
  }

  private static advance(
    previous: HealthDesignationEntity | null,
    command: HealthDesignationValue,
    context: RecordContext,
  ): HealthDesignationEntity | ApplicationError {
    if (!context.decidedByHuman) {
      return new ForbiddenError("health_designation_human_required")
    }

    const transition = TRANSITIONS[command.change.type]

    if (!transition.from.includes(previous?.status ?? null)) {
      return new ConflictError("health_designation_transition_invalid")
    }

    const expected = transition.to === "unchanged" ? previous?.status : transition.to

    if (command.status !== expected) {
      return new ConflictError("health_designation_transition_invalid")
    }

    if (
      previous &&
      (previous.employeeId !== command.employee_id ||
        previous.role !== command.role ||
        JSON.stringify(previous.scopes) !== JSON.stringify(command.scopes))
    ) {
      return new ConflictError("health_designation_content_fixed")
    }

    const acknowledging = command.change.type === "acknowledged"
    const acknowledgedOn = acknowledging ? context.today : (previous?.acknowledgedOn ?? null)

    if (
      command.acknowledged_on !== acknowledgedOn ||
      (acknowledging && previous?.acknowledgedOn !== null)
    ) {
      return new ConflictError("health_designation_acknowledgment_invalid")
    }

    if (acknowledging && context.actorEmployeeId !== command.employee_id) {
      return new ForbiddenError("health_designation_acknowledger_mismatch")
    }

    if (command.change.type === "designated") {
      const payload = previous?.approvalPayload ?? null

      if (!context.approval || !payload) {
        return new ConflictError("health_designation_approval_required")
      }

      if (!context.approval.matches(command.change.application_number, payload)) {
        return new ConflictError("health_designation_approval_mismatch")
      }
    }

    return HealthDesignationEntity.from(command)
  }
}
