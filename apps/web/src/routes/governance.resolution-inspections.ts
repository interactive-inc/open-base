import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareResolutionActor, resolutionFailure } from "@/api/http/prepare-resolution-actor"
import {
  RESOLUTION_INSPECTION_STATUSES,
  resolutionInspectionCommandSchema,
} from "@open-base/core/governance/resolution/domain/resolution-command"
import { saveResolutionInspection } from "@open-base/core/governance/resolution/application/save-resolution-inspection"
import { ResolutionInspectionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/resolution-inspection.repository"

const factory = createFactory<HonoEnv>()
const querySchema = z.strictObject({
  id: z.uuid().lowercase().optional(),
  status: z.enum(RESOLUTION_INSPECTION_STATUSES).optional(),
  history: z.enum(["true", "false"]).optional(),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と株主総会と取締役会の参照権限を検査し、議事録と決議の省略の書面の閲覧と謄写の請求の最新の版か一つの請求のすべての版を、対応した人と日とともに状態で絞って返し、請求者の名前は請求を扱う権限を持つ人にだけ返して、読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareResolutionActor(c, "resolution:read")
    const { history, ...query } = c.req.valid("query")
    const data = await new ResolutionInspectionRepository(actor).list(
      { ...query, history: history === "true" && query.id !== undefined },
      actor.personal,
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
  zValidator("json", resolutionInspectionCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareResolutionActor(c, "resolution:inspection")
    const result = await saveResolutionInspection(
      { inspections: new ResolutionInspectionRepository(actor) },
      command,
      key.data,
      { today: actor.today, decidedByHuman: actor.human },
    )
    if (typeof result === "string") resolutionFailure(result)
    return c.json(result)
  },
)
