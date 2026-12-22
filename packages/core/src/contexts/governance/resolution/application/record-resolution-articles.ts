import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ResolutionArticlesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/resolution-articles.repository"
import { ResolutionArticlesValue } from "@open-base/core/governance/resolution/domain/values/resolution-articles.value"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ResolutionArticlesEntity } from "@open-base/core/governance/resolution/domain/entities/resolution-articles.entity"

type Deps = Readonly<{
  articlesRepository: ResolutionArticlesRepository
}>

type Props = Readonly<{
  expected_revision: number
  board_written_resolution: boolean
  effective_on: string
  article_reference: string
  document: { attachment_id: string; sha256: string } | null
  reason: string
  key: string
}>

/**
 * 決議の省略に関する定款の定めの版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。有効日は前の版
 * より前にしない。版の競合は保存の側で後の方を取り消す。
 */
export class RecordResolutionArticles {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.articlesRepository.load(props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    if (replay)
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: ResolutionArticlesValue.RESOLUTION_ARTICLES_ID, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    const articles = ResolutionArticlesEntity.change(latest, omitKeys(props, ["key"]))
    if (articles instanceof ApplicationError) return articles
    return this.deps.articlesRepository.save(articles, props.key)
  }
}
