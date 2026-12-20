import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareShareholderActor } from "@/api/http/prepare-shareholder-actor"
import { readShareholderRegister } from "@open-base/core/governance/shareholder/application/read-shareholder-register"
import { ShareClassRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/share-class.repository"
import { ShareholderRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder.repository"
import { ShareholderMovementRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-movement.repository"

const factory = createFactory<HonoEnv>()
const querySchema = z.strictObject({ as_of: z.iso.date().optional() })

// @authorization permission - 在籍と株主名簿の参照権限を検査し、指定した日（既定は会社の今日）に有効な種類の版と発行済みの総数、その日までの異動を当てた持株の合計と一致するか、持株のある株主とその日に有効な記載の版を返し、個人の株主の氏名と住所は個人の株主の情報の参照権限を持つ人にだけ返して、返す記載の識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareShareholderActor(c, "shareholder:read")
    const asOf = c.req.valid("query").as_of ?? actor.today
    return c.json(
      await readShareholderRegister(
        {
          classes: new ShareClassRepository(actor),
          shareholders: new ShareholderRepository(actor),
          movements: new ShareholderMovementRepository(actor),
        },
        asOf,
        actor.personal,
      ),
    )
  },
)
