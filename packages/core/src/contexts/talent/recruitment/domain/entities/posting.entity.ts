import {
  postingCommandSchema,
  type PostingCommand,
} from "@open-base/core/talent/recruitment/domain/posting-command"

export const postingSnapshotSchema = postingCommandSchema
export type PostingSnapshot = PostingCommand
export type PostingFailure =
  | "recruitment_posting_revision_conflict"
  | "recruitment_selector_required"
  | "invalid_recruitment_posting_transition"

const RECORD_FIELDS = new Set(["expected_revision", "change", "reason", "status"])

/** 版の記録の項目と状態を除いて、求人の内容が同じか。 */
function sameContent(a: PostingCommand, b: PostingCommand) {
  const content = (value: PostingCommand) =>
    JSON.stringify(Object.entries(value).filter(([key]) => !RECORD_FIELDS.has(key)))
  return content(a) === content(b)
}

function allowsTransition(previous: PostingCommand, next: PostingCommand) {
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

/**
 * 求人の版。変える人は、変える前と後の両方で選考に関わる人でなければならない。
 * 自分を外す変更や、関わらない求人の変更を拒否し、選考に関わる人のいない求人を作らない。
 */
export class PostingEntity {
  private constructor(readonly snapshot: Readonly<PostingSnapshot>) {
    Object.freeze(this)
  }

  static change(
    previous: PostingSnapshot | null,
    input: PostingCommand,
    employeeId: string,
  ): PostingEntity | PostingFailure {
    const next = postingCommandSchema.parse(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "recruitment_posting_revision_conflict"
    if (
      !next.selectors.includes(employeeId) ||
      (previous !== null && !previous.selectors.includes(employeeId))
    )
      return "recruitment_selector_required"
    if (previous && previous.id !== next.id) return "invalid_recruitment_posting_transition"
    const allowed = previous ? allowsTransition(previous, next) : next.change.type === "opened"
    if (!allowed) return "invalid_recruitment_posting_transition"
    return new PostingEntity(next)
  }
}
