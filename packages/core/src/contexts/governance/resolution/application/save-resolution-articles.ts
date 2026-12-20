import {
  RESOLUTION_ARTICLES_ID,
  resolutionArticlesCommandSchema,
  type ResolutionArticlesCommand,
} from "@open-base/core/governance/resolution/domain/resolution-command"
import { ResolutionArticlesEntity } from "@open-base/core/governance/resolution/domain/entities/resolution-articles.entity"
import type { ResolutionArticlesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/resolution-articles.repository"

type Context = Readonly<{ articles: Pick<ResolutionArticlesRepository, "load" | "save"> }>

/**
 * 決議の省略に関する定款の定めの版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。有効日は前の版
 * より前にしない。版の競合は保存の側で後の方を取り消す。
 */
export async function saveResolutionArticles(
  c: Context,
  input: ResolutionArticlesCommand,
  key: string,
) {
  const command = resolutionArticlesCommandSchema.parse(input)
  const { replay, latest } = await c.articles.load(key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: RESOLUTION_ARTICLES_ID, revision: replay.revision }
      : "idempotency_key_reused"
  const articles = ResolutionArticlesEntity.change(latest, command)
  if (typeof articles === "string") return articles
  return c.articles.save(articles, key)
}
