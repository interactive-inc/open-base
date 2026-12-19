import {
  CLOSED_STATUSES,
  type ApplicationStatus,
} from "@open-base/core/talent/recruitment/domain/application-command"
import {
  erasureCommandSchema,
  type ErasureCommand,
} from "@open-base/core/talent/recruitment/domain/erasure-command"

/** 消去を判断するときに読む、候補者の各応募の最新の版。 */
export type ErasureTarget = Readonly<{
  id: string
  revision: number
  status: ApplicationStatus
  erase_due_on: string | null
}>
export type ErasureFailure =
  | "recruitment_candidate_not_found"
  | "recruitment_candidate_in_selection"
  | "recruitment_erasure_not_due"

/** 候補者の消去の期限。全ての応募が選考を終えていなければ null。最も遅い応募の期限を使う。 */
export function candidateEraseDueOn(targets: readonly ErasureTarget[]) {
  if (!targets.length || targets.some((target) => !CLOSED_STATUSES.includes(target.status)))
    return null
  return (
    targets
      .map((target) => target.erase_due_on ?? "9999-12-31")
      .sort()
      .at(-1) ?? null
  )
}

/**
 * 候補者の消去。全ての応募が不採用、辞退、取下げ、取消で終わっていなければ消さない。
 * 期限による消去は、全ての応募の期限が今日までに来ていることを求める。引き渡した候補者は消さない。
 */
export class CandidateErasureEntity {
  private constructor(
    readonly command: Readonly<ErasureCommand>,
    readonly applications: readonly ErasureTarget[],
  ) {
    Object.freeze(this)
  }

  get applicationIds() {
    return this.applications.map((application) => application.id).sort()
  }

  static plan(
    input: ErasureCommand,
    targets: readonly ErasureTarget[],
    today: string,
  ): CandidateErasureEntity | ErasureFailure {
    const command = erasureCommandSchema.parse(input)
    if (!targets.length) return "recruitment_candidate_not_found"
    const due = candidateEraseDueOn(targets)
    if (due === null) return "recruitment_candidate_in_selection"
    if (command.basis === "retention_expired" && due > today) return "recruitment_erasure_not_due"
    return new CandidateErasureEntity(command, targets)
  }
}
