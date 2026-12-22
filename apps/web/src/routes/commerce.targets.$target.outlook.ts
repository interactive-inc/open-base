import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { TargetReferences } from "@/api/http/commerce/target-references"
import { ReadTargetOutlook } from "@open-base/core/commerce/target/interface/queries/read-target-outlook"

const params = z.strictObject({ target: z.uuid().lowercase() })

// @authorization permission - 在籍、営業目標の参照権限、商談と受注の参照権限を検査し、閲覧の範囲に入る会社全体の目標に限り、今の見通しと写しとの比較を返し、読んだ目標、確度、商談、受注、写しの版を監査に残す
export const GET = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const actor = await c.var.requireEmployedActor("target:read")
  const references = new TargetReferences(c, actor)
  const context = withRevisionAccess(c, actor)
  const { target: id } = c.req.valid("param")
  const readTargetOutlook = new ReadTargetOutlook(context)
  const result = await readTargetOutlook.execute({ targetId: id, ...references.outlook })
  if (result instanceof ApplicationError) throw toHttpException(result)
  const { outlook, comparisons } = result
  await actor.disclose("target", [{ id, revision: outlook.target.revision }])
  await actor.disclose("target_probability", [
    { id: outlook.probability.id, revision: outlook.probability.revision },
  ])
  await actor.disclose(
    "target_snapshot",
    comparisons.map((item) => ({ id: item.snapshot_id, revision: 1 })),
  )
  return c.json(result)
})
