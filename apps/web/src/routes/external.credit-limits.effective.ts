import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { ReadEffectiveCreditLimits } from "@open-base/core/external/credit-limit/interface/queries/read-effective-credit-limits"

const querySchema = z.strictObject({
  counterparty_id: z.uuid().lowercase(),
  on: z.iso.date().optional(),
})

// @authorization permission - 在籍と限度額の参照権限を検査し、指定の日に効いている取引先の限度額を通貨ごとに返し、読んだ識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("credit_limit:read")
    const query = c.req.valid("query")
    const on = query.on ?? c.var.businessDateOf(actor.now.toISOString())
    const data = await new ReadEffectiveCreditLimits(c).execute({
      counterpartyId: query.counterparty_id,
      on,
    })
    await actor.disclose(
      "credit_limit",
      data.map((limit) => ({ id: limit.id, revision: limit.revision })),
    )
    return c.json({ on, data })
  },
)
