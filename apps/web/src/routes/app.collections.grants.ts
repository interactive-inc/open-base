import { auditAppFailure } from "@/lib/collection/http/audit-app-failure"
import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { requireSystemStepUp } from "@/lib/system/middlewares/require-system-step-up"
import { prepareCollectionAccess } from "@/lib/collection/http/prepare-collection-access"
import { grantCommand } from "@open-base/core/app/collection/domain/definitions/agent-grant.definition"
import { AgentGrantEntity } from "@open-base/core/app/collection/domain/entities/agent-grant.entity"
import { AgentGrantRepository } from "@open-base/core/app/collection/infrastructure/repositories/agent-grant.repository"

const factory = createFactory<HonoEnv>()
// @authorization permission - 再認証した本人の操作範囲を発行時と実行時に照合し機械による再委任を禁止する
export const POST = factory.createHandlers(
  authenticateSystemAccessToken,
  auditAppFailure,
  requireSystemStepUp,
  zValidator("json", grantCommand),
  async (c) => {
    const command = c.req.valid("json")
    const access = await prepareCollectionAccess(c, "collection:read", command)
    const grant = AgentGrantEntity.issue(
      command,
      access.actor,
      access.tokenVersion,
      access.permissions,
      access.now,
    )
    if (!grant) throw new HTTPException(403)
    if (command.action === "grant") await access.requireIntent({ ...command })
    const saved = await new AgentGrantRepository(access.database).save(
      grant,
      access.guards,
      access.auditRead(command.appId, command.action, { grantId: command.grantId }),
    )
    if (!saved) throw new HTTPException(409)
    return c.json({ grantId: command.grantId, action: command.action })
  },
)
