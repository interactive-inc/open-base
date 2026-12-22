import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { resolveTargetOutlookReader } from "@/api/http/commerce/resolve-target-outlook-reader"
import { ReadTargetOutlook } from "@open-base/core/commerce/target/interface/queries/read-target-outlook"

const params = z.strictObject({ target: z.uuid().lowercase() })

// @authorization permission - 在籍、営業目標の参照権限、商談と受注の参照権限を検査し、閲覧の範囲に入る会社全体の目標に限り、今の見通しと写しとの比較を返し、読んだ受注の版を監査に残す
export const GET = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const actor = await c.var.requireEmployedActor("target:read")
  const reader = resolveTargetOutlookReader(c, actor)
  const context = withRevisionAccess(c, actor)
  const { target: id } = c.req.valid("param")
  const readTargetOutlook = new ReadTargetOutlook(context)
  const result = await readTargetOutlook.execute({ targetId: id, ...reader })
  if (result instanceof ApplicationError) {
    throw toHttpException(result)
  }
  return c.json(result)
})
