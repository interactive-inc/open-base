import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareTargetActor } from "@/api/http/prepare-target-actor"
import { readTargetOutlook } from "@open-base/core/commerce/target/application/outlook/read-target-outlook"
import { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import { TargetProbabilityRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-probability.repository"
import { TargetSnapshotRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-snapshot.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ target: z.uuid().lowercase() })

// @authorization permission - 在籍、営業目標の参照権限、商談と受注の参照権限を検査し、閲覧の範囲に入る会社全体の目標に限り、今の見通しと写しとの比較を返し、読んだ目標、確度、商談、受注、写しの版を監査に残す
export const GET = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const actor = await prepareTargetActor(c, "target:read")
  const { target: id } = c.req.valid("param")
  const result = await readTargetOutlook(
    {
      targets: new TargetRepository(actor),
      probabilities: new TargetProbabilityRepository(actor),
      snapshots: new TargetSnapshotRepository(actor),
    },
    id,
    actor.outlook,
  )
  if (typeof result === "string")
    throw new HTTPException(result === "target_unavailable" ? 404 : 409, { message: result })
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
