import { saveArticle } from "@open-base/core/knowledge/document/application/save-article"
import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareDocumentActor } from "@/api/http/prepare-document-actor"
import { articleCommandSchema } from "@open-base/core/knowledge/document/domain/article-command"
import { ArticleRepository } from "@open-base/core/knowledge/document/infrastructure/repositories/article.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と知識台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator(
    "query",
    catalogQuerySchema.safeExtend({
      as_of: z.iso.date().optional(),
      subject: z.string().trim().min(1).max(200).optional(),
    }),
  ),
  async (c) => {
    const actor = await prepareDocumentActor(c, "document:read")
    const repository = new ArticleRepository(actor, actor.employeeId, actor.today)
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
  zValidator("json", articleCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareDocumentActor(
      c,
      command.action === "verify" || command.action === "dispute"
        ? "document:verify"
        : "document:write",
    )
    const repository = new ArticleRepository(actor, actor.employeeId, actor.today)
    const result = await saveArticle(
      repository,
      command,
      key.data,
      actor.employeeId,
      actor.permissionKeys.has("document:verify"),
      actor.active,
    )
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
