import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/verify-bearer"
import { DeleteArticle } from "@open-base/core/knowledge/document/application/delete-article"
import { ArticleRepository } from "@open-base/core/knowledge/document/infrastructure/repositories/article.repository"

const params = z.strictObject({ document: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と知識台帳の変更権限を検査し、作成した人の資料だけを読んだ最新の版で全ての版ごと消す。決定の記録と、他の資料が出典に挙げる資料は断る。版と参照を削除と同じバッチで照合し、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("document:write", "document:read")
    const today = c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, { ...actor, today })
    const { document: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const articleRepository = new ArticleRepository(context)
    const deleteArticle = new DeleteArticle(context, {
      articleRepository,
    })
    const result = await deleteArticle.execute({ id, expected_revision })
    if (result === "article_unavailable") throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
