import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { resolutionInspectionInputSchema } from "@/api/http/governance/resolution-inspection-input"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { RecordResolutionInspection } from "@open-base/core/governance/resolution/application/record-resolution-inspection"
import { ResolutionInspectionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/resolution-inspection.repository"

/** 閲覧と謄写の請求の状態。 */
const resolutionInspectionStatusSchema = z.enum(["received", "complied", "refused"])

const querySchema = z.strictObject({
  id: z.uuid().lowercase().optional(),
  status: resolutionInspectionStatusSchema.optional(),
  history: z.enum(["true", "false"]).optional(),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と株主総会と取締役会の参照権限を検査し、議事録と決議の省略の書面の閲覧と謄写の請求の最新の版か一つの請求のすべての版を、対応した人と日とともに状態で絞って返し、請求者の名前は請求を扱う権限を持つ人にだけ返して、読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("resolution:read")
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const { history, ...query } = c.req.valid("query")
    const resolutionInspectionRepository = new ResolutionInspectionRepository(context)
    const data = await resolutionInspectionRepository.list(
      { ...query, history: history === "true" && query.id !== undefined },
      actor.permissionKeys.has("resolution:inspection"),
    )
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と株主総会と取締役会の参照と請求の権限を検査し、記録された議事録か決議の省略の提案への請求の版を、対象、請求者、種類、理由、受け付けた日、裁判所の許可の参照を変えずに足し、応じたか拒んだ請求には版を足さず、拒んだ記録は人の本人だけが理由とともに残し、拒むかは判定しない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", resolutionInspectionInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("resolution:inspection", "resolution:read")
    const today = c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const inspectionsRepository = new ResolutionInspectionRepository(context)
    const recordResolutionInspection = new RecordResolutionInspection(context, {
      inspectionsRepository,
    })
    const result = await recordResolutionInspection.execute({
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
