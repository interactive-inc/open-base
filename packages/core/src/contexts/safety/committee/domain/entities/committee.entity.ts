import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import { CommitteeChangeValue } from "@open-base/core/safety/committee/domain/values/committee-change.value"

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

  static change(
    previous: CommitteeChangeValue | null,
    input: CommitteeChangeValue,
  ): CommitteeEntity | ApplicationError {
    const next = new CommitteeChangeValue(input)

    if (!previous && (next.status !== "active" || next.reason !== null)) {
      return new ConflictError("committee_first_revision_invalid")
    }

    if (previous && next.reason === null) {
      return new ConflictError("committee_reason_required")
    }

    if (previous?.status === "dissolved") {
      return new ConflictError("committee_dissolved")
    }

    if (previous && previous.kind !== next.kind) {
      return new ConflictError("committee_kind_fixed")
    }

    if (next.members.filter((member) => member.seat === "chair").length !== 1) {
      return new ConflictError("committee_chair_invalid")
    }

    return new CommitteeEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      kind: next.kind,
      name: next.name,
      workplace: next.workplace,
      members: next.members,
      status: next.status,
      reason: next.reason,
    })
  }
}
