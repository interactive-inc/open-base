import { ConflictError, ForbiddenError, type ApplicationError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { WhistleblowingDesignationValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-designation.value"
import type { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"

type Transition = Readonly<{
  from: ReadonlyArray<WhistleblowingDesignationValue["status"] | null>
  to: WhistleblowingDesignationValue["status"] | "unchanged"
}>

/** 変更の種類ごとの、前の状態と後の状態。受諾は状態を変えず、受諾した日だけを決める。 */
const TRANSITIONS: Readonly<Record<WhistleblowingDesignationValue["change"]["type"], Transition>> =
  {
    proposed: { from: [null], to: "proposed" },
    withdrawn: { from: ["proposed"], to: "withdrawn" },
    designated: { from: ["proposed"], to: "designated" },
    acknowledged: { from: ["designated"], to: "unchanged" },
    release_proposed: { from: ["designated"], to: "release_proposed" },
    release_withdrawn: { from: ["release_proposed"], to: "designated" },
    released: { from: ["release_proposed"], to: "released" },
  }

/** 版を記録する日、人、確かめた承認。 */
type RecordContext = Readonly<{
  today: string
  actorEmployeeId: string
  decidedByHuman: boolean
  approval: ApprovedSubmission | null
}>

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
  change: WhistleblowingDesignationValue["change"]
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

  /** 確かめ終えた内容をそのまま持つ版。保存した版を読み戻すときにも使う。 */
  static from(command: WhistleblowingDesignationValue): WhistleblowingDesignationEntity {
    return new WhistleblowingDesignationEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      employeeId: command.employee_id,
      kinds: command.kinds,
      status: command.status,
      acknowledgedOn: command.acknowledged_on,
      change: command.change,
      reason: command.reason,
    })
  }

  /** 最初の版を記録する。最初の版は案に限る。 */
  static open(
    command: WhistleblowingDesignationValue,
    context: RecordContext,
  ): WhistleblowingDesignationEntity | ApplicationError {
    return WhistleblowingDesignationEntity.advance(null, command, context)
  }

  /** この版の次の版を記録する。 */
  revise(
    command: WhistleblowingDesignationValue,
    context: RecordContext,
  ): WhistleblowingDesignationEntity | ApplicationError {
    return WhistleblowingDesignationEntity.advance(this, command, context)
  }

  /** この版の番号。 */
  get revision() {
    return this.baseRevision + 1
  }

  /** 担当者として通報の中身を読める指定か。指定を受けて本人が受諾し、まだ解除していない指定に限る。 */
  get isEffective() {
    return (
      (this.status === "designated" || this.status === "release_proposed") &&
      this.acknowledgedOn !== null
    )
  }

  /** 取り下げも解除もしていない指定か。案も含む。 */
  get isOpen() {
    return this.status !== "withdrawn" && this.status !== "released"
  }

  /**
   * 担当者の指定と解除を判断する申請の本文。指定の案と解除の案のときだけ返し、それ以外は null。案を書いた版を指すので、
   * 判断する内容が一つに決まる。`whistleblowing_terms` は判断の画面に出す要約で、指定する従業員と受け持つ種類だけを
   * 載せ、通報の中身は載せない。
   */
  get approvalPayload() {
    if (this.status !== "proposed" && this.status !== "release_proposed") {
      return null
    }

    return {
      whistleblowing_action:
        this.status === "proposed" ? ("designate" as const) : ("release" as const),
      whistleblowing_designation_id: this.id,
      whistleblowing_designation_revision: this.revision,
      whistleblowing_terms: JSON.stringify({ employee_id: this.employeeId, kinds: this.kinds }),
    }
  }

  /** 同じ内容の要求か。冪等キーの再送を見分けるために使う。 */
  isSameAs(command: WhistleblowingDesignationValue) {
    return sameJson(this, WhistleblowingDesignationEntity.from(command))
  }

  private static advance(
    previous: WhistleblowingDesignationEntity | null,
    command: WhistleblowingDesignationValue,
    context: RecordContext,
  ): WhistleblowingDesignationEntity | ApplicationError {
    if (!context.decidedByHuman) {
      return new ForbiddenError("whistleblowing_designation_human_required")
    }

    const transition = TRANSITIONS[command.change.type]

    if (!transition.from.includes(previous?.status ?? null)) {
      return new ConflictError("whistleblowing_designation_transition_invalid")
    }

    const expected = transition.to === "unchanged" ? previous?.status : transition.to

    if (command.status !== expected) {
      return new ConflictError("whistleblowing_designation_transition_invalid")
    }

    if (
      previous &&
      (previous.employeeId !== command.employee_id ||
        JSON.stringify(previous.kinds) !== JSON.stringify(command.kinds))
    ) {
      return new ConflictError("whistleblowing_designation_content_fixed")
    }

    const acknowledging = command.change.type === "acknowledged"
    const acknowledgedOn = acknowledging ? context.today : (previous?.acknowledgedOn ?? null)

    if (
      command.acknowledged_on !== acknowledgedOn ||
      (acknowledging && previous?.acknowledgedOn !== null)
    ) {
      return new ConflictError("whistleblowing_designation_acknowledgment_invalid")
    }

    if (acknowledging && context.actorEmployeeId !== command.employee_id) {
      return new ForbiddenError("whistleblowing_designation_acknowledger_mismatch")
    }

    if (command.change.type === "designated" || command.change.type === "released") {
      const payload = previous?.approvalPayload ?? null

      if (!context.approval || !payload) {
        return new ConflictError("whistleblowing_designation_approval_required")
      }

      if (!context.approval.matches(command.change.application_number, payload)) {
        return new ConflictError("whistleblowing_designation_approval_mismatch")
      }
    }

    return WhistleblowingDesignationEntity.from(command)
  }
}
