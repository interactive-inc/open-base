import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import {
  prepareWhistleblowingEmployee,
  prepareWhistleblowingManager,
  whistleblowingFailure,
} from "@/api/http/prepare-whistleblowing-actor"
import { whistleblowingNoticeSchema } from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import { saveWhistleblowingNotice } from "@open-base/core/compliance/whistleblowing/application/save-whistleblowing-notice"
import { WhistleblowingNoticeRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-notice.repository"

const factory = createFactory<HonoEnv>()

// @authorization authenticated - 在籍する人の本人なら権限なしに、窓口と担当者を周知した記録の版を返し、通報の中身にも件数にも触れない
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await prepareWhistleblowingEmployee(c)
    const query = c.req.valid("query")
    const data = await new WhistleblowingNoticeRepository(actor).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と周知の記録の権限を検査し、人の本人だけが周知した日、方法、相手、要約、原本のハッシュを版で残し、取り消した記録には版を足さない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", whistleblowingNoticeSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareWhistleblowingManager(c, "whistleblowing:notice:write")
    const result = await saveWhistleblowingNotice(
      { notices: new WhistleblowingNoticeRepository(actor) },
      command,
      key.data,
      { today: actor.today, decidedByHuman: actor.human },
    )
    if (typeof result === "string") whistleblowingFailure(result)
    return c.json(result)
  },
)
