import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ArticleRepository } from "@open-base/core/knowledge/document/infrastructure/repositories/article.repository"
import { expect, test } from "vitest"
import { DeleteArticle } from "@open-base/core/knowledge/document/application/delete-article"

/** 作成した人の最新の版だけを返す資料の台帳。 */
function articles(latest: { revision: number; kind: string } | null, outcome: unknown = {}) {
  const calls: unknown[] = []
  return {
    calls,
    repository: {
      latest: async () =>
        latest && {
          revision: latest.revision,
          content: { isDecision: latest.kind === "decision" },
        },
      delete: async (command: unknown) => {
        calls.push(command)
        return outcome
      },
    } as never,
  }
}

const id = crypto.randomUUID()

test("決定の記録でない資料は読んだ版で消し、決定の記録は消さない", async () => {
  const minutes = articles({ revision: 3, kind: "minutes" }, { id, deleted_revisions: 3 })
  const staleArticleRevision = await new DeleteArticle(unitContext, {
    articleRepository: repositoryFake(ArticleRepository, minutes.repository),
  }).execute({
    id,
    expected_revision: 2,
  })
  expect(staleArticleRevision).toBeInstanceOf(ConflictError)
  expect(staleArticleRevision).toMatchObject({ code: "stale_article_revision" })
  expect(minutes.calls).toEqual([])
  expect(
    await new DeleteArticle(unitContext, {
      articleRepository: repositoryFake(ArticleRepository, minutes.repository),
    }).execute({
      id,
      expected_revision: 3,
    }),
  ).toEqual({
    id,
    deleted_revisions: 3,
  })
  const decision = articles({ revision: 1, kind: "decision" })
  const decisionArticleRetained = await new DeleteArticle(unitContext, {
    articleRepository: repositoryFake(ArticleRepository, decision.repository),
  }).execute({
    id,
    expected_revision: 1,
  })
  expect(decisionArticleRetained).toBeInstanceOf(ConflictError)
  expect(decisionArticleRetained).toMatchObject({ code: "decision_article_retained" })
  expect(decision.calls).toEqual([])
  const articleUnavailable = await new DeleteArticle(unitContext, {
    articleRepository: repositoryFake(ArticleRepository, articles(null).repository),
  }).execute({
    id,
    expected_revision: 1,
  })
  expect(articleUnavailable).toBeInstanceOf(NotFoundError)
  expect(articleUnavailable).toMatchObject({ code: "article_not_found" })
})

test("出典に挙がる資料は消す文が断り、引用されていることを返す", async () => {
  const cited = articles(
    { revision: 1, kind: "summary" },
    new ConflictError("catalog_record_referenced"),
  )
  const articleReferenced = await new DeleteArticle(unitContext, {
    articleRepository: repositoryFake(ArticleRepository, cited.repository),
  }).execute({
    id,
    expected_revision: 1,
  })
  expect(articleReferenced).toBeInstanceOf(ConflictError)
  expect(articleReferenced).toMatchObject({ code: "article_referenced" })
})
