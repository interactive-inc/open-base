import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareShareholderActor, shareholderFailure } from "@/api/http/prepare-shareholder-actor"
import {
  SHAREHOLDER_INSPECTION_STATUSES,
  shareholderInspectionCommandSchema,
} from "@open-base/core/governance/shareholder/domain/shareholder-command"
import { saveShareholderInspection } from "@open-base/core/governance/shareholder/application/save-shareholder-inspection"
import { ShareholderInspectionRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-inspection.repository"

const factory = createFactory<HonoEnv>()
const querySchema = z.strictObject({
  id: z.uuid().lowercase().optional(),
  status: z.enum(SHAREHOLDER_INSPECTION_STATUSES).optional(),
  history: z.enum(["true", "false"]).optional(),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と株主名簿の参照権限を検査し、閲覧と謄写の請求の最新の版か一つの請求のすべての版を、対応した人と日とともに状態で絞って返し、請求者の名前は個人の株主の情報の参照権限を持つ人にだけ返して、読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareShareholderActor(c, "shareholder:read")
    const { history, ...query } = c.req.valid("query")
    const data = await new ShareholderInspectionRepository(actor).list(
      { ...query, history: history === "true" && query.id !== undefined },
      actor.personal,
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
  zValidator("json", shareholderInspectionCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareShareholderActor(c, "shareholder:inspection")
    const result = await saveShareholderInspection(
      { inspections: new ShareholderInspectionRepository(actor) },
      command,
      key.data,
      { today: actor.today, decidedByHuman: actor.human },
    )
    if (typeof result === "string") shareholderFailure(result)
    return c.json(result)
  },
)
