import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { ApplicationRetentionValue } from "@open-base/core/recruitment/recruitment/domain/values/application-retention.value"
import type { ErasureChangeValue } from "@open-base/core/recruitment/recruitment/domain/values/erasure-change.value"

type Props = Readonly<{
  version: ErasureChangeValue
  /** 候補者の全ての応募の最新の版。 */
  applications: readonly ApplicationRetentionValue[]
}>

/**
 * 候補者の消去。全ての応募が不採用、辞退、取下げ、取消で終わっていなければ消さない。
 * 期限による消去は、全ての応募の期限が今日までに来ていることを求める。引き渡した候補者は消さない。
 */
export class CandidateErasureEntity {
  readonly version
  readonly applications
  readonly documents

  constructor(props: Props) {
    this.version = props.version
    this.applications = props.applications

    this.documents = this.applications
      .flatMap((item) => item.documents)
      .sort((a, b) => a.attachment_id.localeCompare(b.attachment_id))

    Object.freeze(this)
  }

  static plan(
    command: ErasureChangeValue,
    applications: readonly ApplicationRetentionValue[],
    today: string,
  ) {
    if (!applications.length) {
      return new NotFoundError("recruitment_candidate_not_found")
    }

    const erasure = new CandidateErasureEntity({ version: command, applications })

    if (erasure.dueOn === null) {
      return new ConflictError("recruitment_candidate_in_selection")
    }

    return command.basis === "retention_expired" && erasure.dueOn > today
      ? new ConflictError("recruitment_erasure_not_due")
      : erasure
  }

  get applicationIds() {
    return this.applications.map((application) => application.id).sort()
  }

  /** 候補者の消去の期限。全ての応募が選考を終えていなければ null。最も遅い応募の期限を使う。 */
  get dueOn() {
    if (this.applications.some((application) => !application.isClosed)) {
      return null
    }

    return (
      this.applications
        .map((application) => application.erase_due_on ?? "9999-12-31")
        .sort()
        .at(-1) ?? null
    )
  }
}
