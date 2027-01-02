import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import type { PostingChangeValue } from "@open-base/core/recruitment/recruitment/domain/values/posting-change.value"

type Props = Readonly<{ version: PostingChangeValue }>

/**
 * 求人の版。変える人は、変える前と後の両方で選考に関わる人でなければならない。
 * 自分を外す変更や、関わらない求人の変更を拒否し、選考に関わる人のいない求人を作らない。
 */
export class PostingEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: PostingChangeValue, employeeId: string) {
    if (command.expected_revision !== 0) {
      return new ConflictError("recruitment_posting_revision_conflict")
    }

    const posting = new PostingEntity({ version: command })

    if (!posting.isSelectedBy(employeeId)) {
      return new ForbiddenError("recruitment_selector_required")
    }

    return command.change.type === "opened"
      ? posting
      : new ConflictError("invalid_recruitment_posting_transition")
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: PostingChangeValue, employeeId: string) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("recruitment_posting_revision_conflict")
    }

    const next = new PostingEntity({ version: command })

    if (!next.isSelectedBy(employeeId) || !this.isSelectedBy(employeeId)) {
      return new ForbiddenError("recruitment_selector_required")
    }

    return command.id === this.id && this.allows(command)
      ? next
      : new ConflictError("invalid_recruitment_posting_transition")
  }

  /** 選考に関わる人か。 */
  isSelectedBy(employeeId: string) {
    return this.version.selectors.includes(employeeId)
  }

  private allows(next: PostingChangeValue) {
    switch (next.change.type) {
      case "opened":
        return false
      case "revised":
        return this.version.status === "open" && !this.version.hasSameContent(next)
      case "corrected":
        return this.version.status === next.status && !this.version.hasSameContent(next)
      case "closed":
        return this.version.status === "open" && this.version.hasSameContent(next)
      case "reopened":
        return this.version.status === "closed" && this.version.hasSameContent(next)
    }
  }
}
