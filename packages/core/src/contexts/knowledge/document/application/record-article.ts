import { UnprocessableError, ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ArticleRepository } from "@open-base/core/knowledge/document/infrastructure/repositories/article.repository"
import { sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ArticleEntity } from "@open-base/core/knowledge/document/domain/entities/article.entity"
import { ArticleChangeValue } from "@open-base/core/knowledge/document/domain/values/article-change.value"

type Deps = Readonly<{
  articleRepository: ArticleRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  action: "draft" | "publish" | "verify" | "dispute" | "withdraw"
  content?:
    | {
        kind:
          | "minutes"
          | "document"
          | "issue"
          | "procedure"
          | "rule"
          | "decision"
          | "report"
          | "proposal"
          | "summary"
        name: string
        body: string
        origin: "authored" | "observation" | "statement" | "inference"
        attribution: string
        subject: string
        effective_from: string
        effective_until: string | null
        readers: string[]
        sources: {
          id: string
          revision: number
          locator: string
          relation: "supports" | "disputes" | "answers" | "replaces"
        }[]
      }
    | undefined
  reason?: string | undefined
  key: string
  employeeId: string
  canVerify: boolean
  /** 資料を読む人が全員在籍しているか。下書きと公開のときだけ使う。 */
  areReadersActive: boolean
}>

export class RecordArticle {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new ArticleChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      action: props.action,
      content: props.content,
      reason: props.reason,
    })

    const loaded = await this.deps.articleRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (!ArticleChangeValue.acceptsText(command)) {
      return new UnprocessableError("individual_number_detected")
    }

    const article = loaded.latest
      ? loaded.latest.change(command, {
          employeeId: props.employeeId,
          canVerify: props.canVerify,
        })
      : ArticleEntity.open(command, { employeeId: props.employeeId })

    if (article instanceof ApplicationError) {
      return article
    }

    if ((props.action === "draft" || props.action === "publish") && !props.areReadersActive) {
      return new ConflictError("article_reader_inactive")
    }

    if (
      props.action !== "withdraw" &&
      !(await this.deps.articleRepository.areSourcesVisible(article.content.sources))
    ) {
      return new ConflictError("article_source_unavailable")
    }

    return this.deps.articleRepository.save(article, props.key)
  }
}
