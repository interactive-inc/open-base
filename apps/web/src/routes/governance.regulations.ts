import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { RegulationAttachmentAdapter } from "@open-base/core/governance/regulation/infrastructure/adapters/regulation-attachment.adapter"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { RegulationChangeValue } from "@open-base/core/governance/regulation/domain/values/regulation-change.value"
import { RecordRegulation } from "@open-base/core/governance/regulation/application/record-regulation"
import { RegulationRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation.repository"

const querySchema = catalogQuerySchema.safeExtend({
  status: z.enum(["draft", "established", "cancelled"]).optional(),
  kind: RegulationChangeValue.regulationKindSchema.optional(),
  expires_by: z.iso.date().optional(),
})

// @authorization permission - 在籍と規程の参照権限を検査し、下書きを含むすべての版を返し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("regulation:read")
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const regulationRepository = new RegulationRepository(context)
    const data = await regulationRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と規程の参照と変更の権限を検査し、確定は下書きを記録した人以外のSystemの承認を求め、更新の担当者の在籍と原本の添付を同じバッチで照合する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", RegulationChangeValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("regulation:write", "regulation:read")
    const today = c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const regulationsRepository = new RegulationRepository(context)
    const attachmentAdapter = new RegulationAttachmentAdapter(context)
    const recordRegulation = new RecordRegulation(context, {
      regulationsRepository,
      attachmentAdapter,
      accountId: actor.accountId,
      now: actor.now,
      isActiveEmployee: (id) => c.var.employees.allActiveOn([id], today),
      authorize: (number, author, submittedAt) =>
        c.var.verifyApproval({
          number,
          author,
          submittedAt,
          procedure: c.env.REGULATION_APPROVAL_PROCEDURE,
          accountId: actor.accountId,
          at: actor.now,
          subject: "regulation",
        }),
    })
    const result = await recordRegulation.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
