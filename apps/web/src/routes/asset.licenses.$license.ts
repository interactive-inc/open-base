import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareLicenseActor } from "@/api/http/prepare-license-actor"
import { deleteLicense } from "@open-base/core/asset/license/application/delete-license"
import { LicenseRepository } from "@open-base/core/asset/license/infrastructure/repositories/license.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ license: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍とソフトウェアの契約の変更権限を検査し、契約を読んだ最新の版で全ての版ごと消す。割当のどれかの版が契約を指していればtriggerが断り、版を削除と同じバッチで照合して、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await prepareLicenseActor(c, "license:write")
    const { license: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const result = await deleteLicense(new LicenseRepository(actor), { id, expected_revision })
    if (result === "license_unavailable") throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
