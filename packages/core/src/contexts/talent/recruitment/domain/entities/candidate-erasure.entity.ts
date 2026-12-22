import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import {
  ApplicationChangeValue,
  type ApplicationStatus,
} from "@open-base/core/talent/recruitment/domain/values/application-change.value"
import { ErasureChangeValue } from "@open-base/core/talent/recruitment/domain/values/erasure-change.value"

/** 消去を判断するときに読む、候補者の各応募の最新の版。 */
export type ErasureTarget = Readonly<{
  id: string
  revision: number
  status: ApplicationStatus
  erase_due_on: string | null
}>
type Props = Readonly<{
  candidateId: string
  basis: "retention_expired" | "candidate_request"
  applications: readonly ErasureTarget[]
}>

/**
 * 候補者の消去。全ての応募が不採用、辞退、取下げ、取消で終わっていなければ消さない。
 * 期限による消去は、全ての応募の期限が今日までに来ていることを求める。引き渡した候補者は消さない。
 */
export class CandidateErasureEntity {
  readonly candidateId
  readonly basis
  readonly applications

  private constructor(props: Props) {
    this.candidateId = props.candidateId
    this.basis = props.basis
    this.applications = props.applications
    Object.freeze(this)
  }

  get applicationIds() {
    return this.applications.map((application) => application.id).sort()
  }

  /** 候補者の消去の期限。全ての応募が選考を終えていなければ null。最も遅い応募の期限を使う。 */
  static dueOn(targets: readonly ErasureTarget[]) {
    if (
      !targets.length ||
      targets.some((target) => !ApplicationChangeValue.CLOSED_STATUSES.includes(target.status))
    ) {
      return null
    }

    return (
      targets
        .map((target) => target.erase_due_on ?? "9999-12-31")
        .sort()
        .at(-1) ?? null
    )
  }

  static plan(
    input: ErasureChangeValue,
    targets: readonly ErasureTarget[],
    today: string,
  ): CandidateErasureEntity | ApplicationError {
    const command = new ErasureChangeValue(input)

    if (!targets.length) {
      return new NotFoundError("recruitment_candidate_not_found")
    }

    const due = CandidateErasureEntity.dueOn(targets)

    if (due === null) {
      return new ConflictError("recruitment_candidate_in_selection")
    }

    if (command.basis === "retention_expired" && due > today) {
      return new ConflictError("recruitment_erasure_not_due")
    }

    return new CandidateErasureEntity({
      candidateId: command.candidate_id,
      basis: command.basis,
      applications: targets,
    })
  }
}
