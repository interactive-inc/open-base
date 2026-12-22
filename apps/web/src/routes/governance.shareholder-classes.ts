import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { ShareClassValue } from "@open-base/core/governance/shareholder/domain/values/share-class.value"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { RecordShareClass } from "@open-base/core/governance/shareholder/application/record-share-class"
import { ShareClassRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/share-class.repository"
import { ShareholderMovementRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-movement.repository"

const querySchema = z.strictObject({
  id: z.uuid().lowercase().optional(),
  history: z.enum(["true", "false"]).optional(),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と株主名簿の参照権限を検査し、株式の種類の最新の版か一つの種類のすべての版を、名前、発行済みの総数、有効日とともに返し、読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("shareholder:read")
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const { history, ...query } = c.req.valid("query")
    const shareClassRepository = new ShareClassRepository(context)
    const data = await shareClassRepository.list({
      ...query,
      history: history === "true" && query.id !== undefined,
    })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と株主名簿の参照と変更の権限を検査し、株式の種類の版を、有効日を前の版と記録済みの異動の最後の有効日より前にせずに足す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", ShareClassValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("shareholder:write", "shareholder:read")
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const classesRepository = new ShareClassRepository(context)
    const movementsRepository = new ShareholderMovementRepository(context)
    const recordShareClass = new RecordShareClass(context, {
      classesRepository,
      movementsRepository,
    })
    const result = await recordShareClass.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
