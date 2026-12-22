import { ConflictError } from "@open-base/core/lib/errors"
import type { ArticleRepository } from "@open-base/core/knowledge/document/infrastructure/repositories/article.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ArticleEntity } from "@open-base/core/knowledge/document/domain/entities/article.entity"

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
    const change = omitKeys(props, ["key", "employeeId", "canVerify", "areReadersActive"])
    const loaded = await this.deps.articleRepository.load(change, props.key)

    const previous = loaded.previous
    const replay = loaded.replay

    if (replay) {
      const id = replay.snapshot.id
      const expected_revision = replay.snapshot.expected_revision
      const action = replay.snapshot.action
      const content = replay.snapshot.content
      const reason = replay.snapshot.reason

      const same =
        props.id === id &&
        props.action === action &&
        props.expected_revision === expected_revision &&
        props.reason === reason &&
        (action !== "draft" || sameJson(props.content, content))

      return same ? { id, revision: replay.revision } : new ConflictError("idempotency_key_reused")
    }

    if (
      props.reason === undefined &&
      (ArticleEntity.isDecision(previous?.content) || ArticleEntity.isDecision(props.content))
    ) {
      return new ConflictError("article_reason_required")
    }

    const entity = ArticleEntity.change(previous, change, props.employeeId, props.canVerify)

    if (!entity) {
      return new ConflictError("article_unavailable")
    }

    if ((props.action === "draft" || props.action === "publish") && !props.areReadersActive) {
      return new ConflictError("article_reader_inactive")
    }

    if (
      props.action !== "withdraw" &&
      !(await this.deps.articleRepository.areSourcesVisible(entity.content.sources))
    ) {
      return new ConflictError("article_source_unavailable")
    }

    return this.deps.articleRepository.save(entity, props.key)
  }
}
