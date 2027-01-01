import { documentInputSchema } from "@/api/http/knowledge/document-input"
import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { RecordArticle } from "@open-base/core/knowledge/document/application/record-article"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { ArticleRepository } from "@open-base/core/knowledge/document/infrastructure/repositories/article.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

// @authorization permission - 在籍と知識台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator(
    "query",
    catalogQuerySchema.safeExtend({
      as_of: z.iso.date().optional(),
      subject: z.string().trim().min(1).max(200).optional(),
      verification: z.enum(["verified", "disputed", "unchecked"]).optional(),
      source_id: z.uuid().lowercase().optional(),
    }),
  ),
  async (c) => {
    const actor = await c.var.requireEmployedActor("document:read")
    const today = c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, { ...actor, today })
    const repository = new ArticleRepository(context)
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と知識台帳の変更権限を検査する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", documentInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor(
      command.action === "verify" || command.action === "dispute"
        ? "document:verify"
        : "document:write",
      "document:read",
    )
    const today = c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, { ...actor, today })
    const repository = new ArticleRepository(context)
    const recordArticle = new RecordArticle(context, { articleRepository: repository })
    const areReadersActive = async () => {
      const readers =
        command.content?.readers ?? (await repository.latest(command.id))?.content.readers
      return c.var.employees.active(readers ?? [])
    }
    const result = await recordArticle.execute({
      ...command,
      key: key.data,
      employeeId: actor.employeeId,
      canVerify: actor.permissionKeys.has("document:verify"),
      areReadersActive:
        command.action === "draft" || command.action === "publish"
          ? await areReadersActive()
          : false,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
