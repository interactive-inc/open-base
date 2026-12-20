import {
  committeeSchema,
  type Committee,
} from "@open-base/core/safety/committee/domain/committee-command"

export type CommitteeFailure =
  | "committee_first_revision_invalid"
  | "committee_reason_required"
  | "committee_dissolved"
  | "committee_kind_fixed"
  | "committee_chair_invalid"

/**
 * 委員会の版。最初の版は設置で、二つ目からの版は理由を持つ。種類は変えず、議長は一人。解散した委員会には版を足さない。
 */
export class CommitteeEntity {
  private constructor(readonly snapshot: Readonly<Committee>) {
    Object.freeze(this)
  }

  static change(previous: Committee | null, input: Committee): CommitteeEntity | CommitteeFailure {
    const next = Object.freeze(committeeSchema.parse(input))
    if (!previous && (next.status !== "active" || next.reason !== null))
      return "committee_first_revision_invalid"
    if (previous && next.reason === null) return "committee_reason_required"
    if (previous?.status === "dissolved") return "committee_dissolved"
    if (previous && previous.kind !== next.kind) return "committee_kind_fixed"
    if (next.members.filter((member) => member.seat === "chair").length !== 1)
      return "committee_chair_invalid"
    return new CommitteeEntity(next)
  }
}
