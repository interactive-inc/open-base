import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareShareholderActor, shareholderFailure } from "@/api/http/prepare-shareholder-actor"
import { shareholderCommandSchema } from "@open-base/core/governance/shareholder/domain/shareholder-command"
import { saveShareholder } from "@open-base/core/governance/shareholder/application/save-shareholder"
import { ShareholderRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder.repository"

const factory = createFactory<HonoEnv>()
const querySchema = z.strictObject({
  id: z.uuid().lowercase().optional(),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と株主名簿の参照権限を検査し、記載の最新の版を返し、個人の株主の氏名、住所、理由は個人の株主の情報の参照権限を持つ人にだけ返して、それ以外には識別子、版、区分だけを返し、名前や住所では検索させず、読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareShareholderActor(c, "shareholder:read")
    const query = c.req.valid("query")
    const data = await new ShareholderRepository(actor).list(
      { ...query, history: false },
      actor.personal,
    )
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と株主名簿の参照と変更の権限を検査し、記載の版を、氏名か名称と住所を受け取ったまま、区分を変えず、有効日を前の版より前にせずに足し、社外の人物や従業員とは結び付けない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", shareholderCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareShareholderActor(c, "shareholder:write")
    const result = await saveShareholder(
      { shareholders: new ShareholderRepository(actor) },
      command,
      key.data,
    )
    if (typeof result === "string") shareholderFailure(result)
    return c.json(result)
  },
)
