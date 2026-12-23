import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import type { CommitteeChangeValue } from "@open-base/core/safety/committee/domain/values/committee-change.value"
import { sameJson } from "@open-base/core/lib/utils"

type CommitteeMembers = {
  employee_id: string
  seat:
    | "other"
    | "occupational_physician"
    | "health_supervisor"
    | "chair"
    | "safety_manager"
    | "safety_experienced"
    | "health_experienced"
    | "measurement_expert"
  recommended: boolean
}[]

type Props = Readonly<{
  id: string
  baseRevision: number
  kind: "safety" | "health" | "safety_and_health"
  name: string
  workplace: string
  members: CommitteeMembers
  status: "active" | "dissolved"
  reason: string | null
}>

/**
 * 委員会の版。最初の版は設置で、二つ目からの版は理由を持つ。種類は変えず、議長は一人。解散した委員会には版を足さない。
 */
export class CommitteeEntity {
  readonly id
  readonly baseRevision
  readonly kind
  readonly name
  readonly workplace
  readonly members
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.kind = props.kind
    this.name = props.name
    this.workplace = props.workplace
    this.members = props.members
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  /** 確かめ終えた内容をそのまま持つ版。保存した版を読み戻すときにも使う。 */
  static from(command: CommitteeChangeValue): CommitteeEntity {
    return new CommitteeEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      kind: command.kind,
      name: command.name,
      workplace: command.workplace,
      members: command.members,
      status: command.status,
      reason: command.reason,
    })
  }

  /** 最初の版を記録する。 */
  static open(command: CommitteeChangeValue): CommitteeEntity | ApplicationError {
    return CommitteeEntity.advance(null, command)
  }

  /** この版の次の版を記録する。 */
  change(command: CommitteeChangeValue): CommitteeEntity | ApplicationError {
    return CommitteeEntity.advance(this, command)
  }

  /** この版の番号。 */
  get revision() {
    return this.baseRevision + 1
  }

  /** 同じ内容の要求か。冪等キーの再送を見分けるために使う。 */
  isSameAs(command: CommitteeChangeValue) {
    return sameJson(this, CommitteeEntity.from(command))
  }

  private static advance(
    previous: CommitteeEntity | null,
    command: CommitteeChangeValue,
  ): CommitteeEntity | ApplicationError {
    if (!previous && (command.status !== "active" || command.reason !== null)) {
      return new ConflictError("committee_first_revision_invalid")
    }

    if (previous && command.reason === null) {
      return new ConflictError("committee_reason_required")
    }

    if (previous?.status === "dissolved") {
      return new ConflictError("committee_dissolved")
    }

    if (previous && previous.kind !== command.kind) {
      return new ConflictError("committee_kind_fixed")
    }

    if (command.members.filter((member) => member.seat === "chair").length !== 1) {
      return new ConflictError("committee_chair_invalid")
    }

    return CommitteeEntity.from(command)
  }
}
