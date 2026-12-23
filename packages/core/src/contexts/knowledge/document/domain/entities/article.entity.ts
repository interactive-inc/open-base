import { type ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ArticleChangeValue } from "@open-base/core/knowledge/document/domain/values/article-change.value"
import type { ArticleContentValue } from "@open-base/core/knowledge/document/domain/values/article-content.value"

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: ArticleChangeValue
  /** 作成した従業員。 */
  ownerId: string
  /** この版を記録した従業員。 */
  editorId: string
  /** 今の内容。下書きの版で入れ替わり、ほかの版は前の内容を引き継ぐ。 */
  content: ArticleContentValue
  /** 今の内容を書いた版。 */
  contentRevision: number
  status: "draft" | "published" | "withdrawn"
  verification: "unchecked" | "verified" | "disputed"
  /** 今の内容を確認したか、異議を付けた従業員。 */
  reviewerId: string | null
}>

/**
 * 資料の版。作成した人が下書き、公開、撤回を行い、読む人のうち確認の権限を持つ別の人が内容を確かめる。決定の記録は
 * 理由を省けず、別の種類に変えられず、撤回を戻せない。
 */
export class ArticleEntity {
  readonly version
  readonly ownerId
  readonly editorId
  readonly content
  readonly contentRevision
  readonly status
  readonly verification
  readonly reviewerId

  constructor(props: Props) {
    this.version = props.version
    this.ownerId = props.ownerId
    this.editorId = props.editorId
    this.content = props.content
    this.contentRevision = props.contentRevision
    this.status = props.status
    this.verification = props.verification
    this.reviewerId = props.reviewerId
    Object.freeze(this)
  }

  /** 最初の下書き。 */
  static open(
    command: ArticleChangeValue,
    context: Readonly<{ employeeId: string }>,
  ): ArticleEntity | ApplicationError {
    if (command.reason === undefined && command.content?.isDecision) {
      return new ConflictError("article_reason_required")
    }

    if (command.expected_revision !== 0 || !command.content) {
      return new ConflictError("article_unavailable")
    }

    return ArticleEntity.draft(command, command.content, context.employeeId)
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。`canVerify` は確認の権限を持つか。 */
  change(
    command: ArticleChangeValue,
    context: Readonly<{ employeeId: string; canVerify: boolean }>,
  ): ArticleEntity | ApplicationError {
    // 決定の記録は下書きを足しても別の種類に変えないので、最新の版で決まる。
    if (
      command.reason === undefined &&
      (this.content.isDecision || command.content?.isDecision === true)
    ) {
      return new ConflictError("article_reason_required")
    }

    if (command.id !== this.id || command.expected_revision !== this.revision) {
      return new ConflictError("article_unavailable")
    }

    if (command.content) {
      return this.accepts(command.content, context.employeeId)
        ? ArticleEntity.draft(command, command.content, context.employeeId)
        : new ConflictError("article_unavailable")
    }

    if (command.action === "verify" || command.action === "dispute") {
      return this.canReview(context)
        ? this.next(command, context.employeeId, {
            verification: command.action === "verify" ? "verified" : "disputed",
            reviewerId: context.employeeId,
          })
        : new ConflictError("article_unavailable")
    }

    if (context.employeeId !== this.ownerId || this.status === "withdrawn") {
      return new ConflictError("article_unavailable")
    }

    if (command.action === "withdraw") {
      return this.next(command, context.employeeId, { status: "withdrawn" })
    }

    return this.status === "draft"
      ? this.next(command, context.employeeId, { status: "published" })
      : new ConflictError("article_unavailable")
  }

  /** 作成した人の下書きで、出典を外さず、決定の記録の種類と撤回を変えないか。 */
  private accepts(content: ArticleContentValue, employeeId: string) {
    if (this.ownerId !== employeeId || !content.keepsSourcesOf(this.content)) {
      return false
    }

    // 撤回は、決定の記録でない資料の作成者が下書きを足して戻せる。決定の記録の撤回は戻せない。
    if (this.status === "withdrawn" && (this.content.isDecision || content.isDecision)) {
      return false
    }

    return !this.content.isDecision || content.isDecision
  }

  /** 公開した内容を、作成した人でない読む人が確かめるか。 */
  private canReview(context: Readonly<{ employeeId: string; canVerify: boolean }>) {
    return (
      context.canVerify &&
      this.ownerId !== context.employeeId &&
      this.content.readers.includes(context.employeeId) &&
      this.status === "published"
    )
  }

  private next(
    command: ArticleChangeValue,
    editorId: string,
    changed: Partial<Pick<Props, "status" | "verification" | "reviewerId">>,
  ) {
    return new ArticleEntity({
      ownerId: this.ownerId,
      content: this.content,
      contentRevision: this.contentRevision,
      status: this.status,
      verification: this.verification,
      reviewerId: this.reviewerId,
      ...changed,
      version: command,
      editorId,
    })
  }

  /** 内容を入れ替えた下書き。前の内容への確認は引き継がない。作成した人は読む人に挙げない。 */
  private static draft(
    command: ArticleChangeValue,
    content: ArticleContentValue,
    employeeId: string,
  ) {
    if (content.readers.includes(employeeId)) {
      return new ConflictError("article_unavailable")
    }

    return new ArticleEntity({
      version: command,
      ownerId: employeeId,
      editorId: employeeId,
      content,
      contentRevision: command.revision,
      status: "draft",
      verification: "unchecked",
      reviewerId: null,
    })
  }
}
