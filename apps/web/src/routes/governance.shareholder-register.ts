import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { ReadShareholderRegister } from "@open-base/core/governance/shareholder/interface/queries/read-shareholder-register"

const querySchema = z.strictObject({ as_of: z.iso.date().optional() })

// @authorization permission - 在籍と株主名簿の参照権限を検査し、指定した日（既定は会社の今日）に有効な種類の版と発行済みの総数、その日までの異動を当てた持株の合計と一致するか、持株のある株主とその日に有効な記載の版を返し、個人の株主の氏名と住所は個人の株主の情報の参照権限を持つ人にだけ返して、返す記載の識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("shareholder:read")
    const today = c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const asOf = c.req.valid("query").as_of ?? today
    const readShareholderRegister = new ReadShareholderRegister(context)
    const result = await readShareholderRegister.execute({
      asOf,
      personal: actor.permissionKeys.has("shareholder:personal:read"),
    })
    return c.json(result)
  },
)
