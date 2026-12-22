import { ApplicationError, ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import type { WorkingConditions } from "@open-base/core/talent/recruitment/lib/working-conditions-rules"
import { PostingChangeValue } from "@open-base/core/talent/recruitment/domain/values/posting-change.value"

export const postingSnapshotSchema = PostingChangeValue.schema
export type PostingSnapshot = PostingChangeValue
const RECORD_FIELDS = new Set(["expected_revision", "change", "reason", "status"])

/** 版の記録の項目と状態を除いて、求人の内容が同じか。 */
function sameContent(a: PostingChangeValue, b: PostingChangeValue) {
  const content = (value: PostingChangeValue) =>
    JSON.stringify(Object.entries(value).filter((entry) => !RECORD_FIELDS.has(entry[0])))
  return content(a) === content(b)
}

function allowsTransition(previous: PostingChangeValue, next: PostingChangeValue) {
  switch (next.change.type) {
    case "opened":
      return false
    case "revised":
      return previous.status === "open" && !sameContent(previous, next)
    case "corrected":
      return previous.status === next.status && !sameContent(previous, next)
    case "closed":
      return previous.status === "open" && sameContent(previous, next)
    case "reopened":
      return previous.status === "closed" && sameContent(previous, next)
  }
}

type Props = Readonly<{
  id: string
  baseRevision: number
  name: string
  conditions: WorkingConditions
  stages: string[]
  selectors: string[]
  retentionDays: number
  status: "closed" | "open"
  change:
    | { type: "opened" }
    | { type: "revised" }
    | { type: "corrected" }
    | { type: "closed" }
    | { type: "reopened" }
  reason: string
}>

/**
 * 求人の版。変える人は、変える前と後の両方で選考に関わる人でなければならない。
 * 自分を外す変更や、関わらない求人の変更を拒否し、選考に関わる人のいない求人を作らない。
 */
export class PostingEntity {
  readonly id
  readonly baseRevision
  readonly name
  readonly conditions
  readonly stages
  readonly selectors
  readonly retentionDays
  readonly status
  readonly change
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.name = props.name
    this.conditions = props.conditions
    this.stages = props.stages
    this.selectors = props.selectors
    this.retentionDays = props.retentionDays
    this.status = props.status
    this.change = props.change
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: PostingSnapshot | null,
    input: PostingChangeValue,
    employeeId: string,
  ): PostingEntity | ApplicationError {
    const next = new PostingChangeValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("recruitment_posting_revision_conflict")
    }

    if (
      !next.selectors.includes(employeeId) ||
      (previous !== null && !previous.selectors.includes(employeeId))
    ) {
      return new ForbiddenError("recruitment_selector_required")
    }

    if (previous && previous.id !== next.id) {
      return new ConflictError("invalid_recruitment_posting_transition")
    }

    const allowed = previous ? allowsTransition(previous, next) : next.change.type === "opened"

    if (!allowed) {
      return new ConflictError("invalid_recruitment_posting_transition")
    }

    return new PostingEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      name: next.name,
      conditions: next.conditions,
      stages: next.stages,
      selectors: next.selectors,
      retentionDays: next.retention_days,
      status: next.status,
      change: next.change,
      reason: next.reason,
    })
  }
}
