import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { prepareOfferingUnreferenced } from "@/api/http/prepare-offering-unreferenced"
import { deleteOffering } from "@open-base/core/catalog/offering/application/delete-offering"
import { OfferingRepository } from "@open-base/core/catalog/offering/infrastructure/repositories/offering.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ offering: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と商品・サービス台帳の変更権限を検査し、商品・サービスを読んだ最新の版で全ての版ごと消す。在庫の品目、見積、受注、案件のどれかの版が指していれば断り、版と参照を削除と同じバッチで照合して、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await prepareEmployedActor(c, "offering:write")
    const { offering: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const result = await deleteOffering(
      new OfferingRepository(actor),
      { id, expected_revision },
      prepareOfferingUnreferenced(actor.db),
    )
    if (result === "offering_unavailable") throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
