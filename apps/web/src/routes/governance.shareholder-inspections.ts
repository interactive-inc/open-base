import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { shareholderInspectionInputSchema } from "@/api/http/governance/shareholder-inspection-input"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { RecordShareholderInspection } from "@open-base/core/governance/shareholder/application/record-shareholder-inspection"
import { ShareholderInspectionRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-inspection.repository"

/** 閲覧と謄写の請求の状態。 */
const shareholderInspectionStatusSchema = z.enum(["received", "complied", "refused"])

const querySchema = z.strictObject({
  id: z.uuid().lowercase().optional(),
  status: shareholderInspectionStatusSchema.optional(),
  history: z.enum(["true", "false"]).optional(),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と株主名簿の参照権限を検査し、閲覧と謄写の請求の最新の版か一つの請求のすべての版を、対応した人と日とともに状態で絞って返し、請求者の名前は個人の株主の情報の参照権限を持つ人にだけ返して、読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("shareholder:read")
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const { history, ...query } = c.req.valid("query")
    const shareholderInspectionRepository = new ShareholderInspectionRepository(context)
    const data = await shareholderInspectionRepository.list(
      { ...query, history: history === "true" && query.id !== undefined },
      actor.permissionKeys.has("shareholder:personal:read"),
    )
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と株主名簿の参照と請求の権限を検査し、請求者、種類、理由、受け付けた日を最初の版から変えずに版を足し、応じたか拒んだ請求には版を足さず、拒んだ記録は人の本人だけが会社法125条3項の事由を一つ選んで残す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", shareholderInspectionInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("shareholder:inspection", "shareholder:read")
    const today = c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const inspectionsRepository = new ShareholderInspectionRepository(context)
    const recordShareholderInspection = new RecordShareholderInspection(context, {
      inspectionsRepository,
    })
    const result = await recordShareholderInspection.execute({
      ...command,
      key: key.data,
      today,
      decidedByHuman: c.var.resolveOperationPrincipal() === "human",
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
