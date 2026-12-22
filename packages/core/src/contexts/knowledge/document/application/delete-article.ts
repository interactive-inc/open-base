import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { ArticleRepository } from "@open-base/core/knowledge/document/infrastructure/repositories/article.repository"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ArticleEntity } from "@open-base/core/knowledge/document/domain/entities/article.entity"

type Deps = Readonly<{
  articleRepository: ArticleRepository
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/**
 * 資料を全ての版ごと消す。決定の記録でない資料は危険度の低い記録なので、下書きも、公開した資料も、撤回した資料も消せる。
 * 消せるのは作成した人だけで、他の人には無い資料として扱う。決定の記録は消さない。他の資料が
 * 出典に挙げる資料は、出典を外すか引用する資料を先に消すまで消さない。読んだ最新の版を前提にし、消したことは監査に残す。
 * 再送は無い資料として返す。
 */
export class DeleteArticle {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new RevisionToDelete(props)
    const latest = await this.deps.articleRepository.latest(command.id)

    if (!latest) {
      return new NotFoundError("article_unavailable")
    }

    if (ArticleEntity.isDecision(latest.snapshot.content)) {
      return new ConflictError("decision_article_retained")
    }

    if (latest.revision !== command.expected_revision) {
      return new ConflictError("stale_article_revision")
    }

    const result = await this.deps.articleRepository.delete(command)

    if (result instanceof ApplicationError && result.code === "catalog_record_unavailable") {
      return new NotFoundError("article_unavailable", undefined, { cause: result })
    }

    if (result instanceof ApplicationError && result.code === "catalog_record_referenced") {
      return new ConflictError("article_referenced", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("stale_article_revision", undefined, { cause: result })
    }

    return result
  }
}
