import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { WhistleblowingNoticeValue } from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-notice.value"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { requireWhistleblowingEmployee } from "@/api/http/compliance/require-whistleblowing-employee"
import { requireWhistleblowingManager } from "@/api/http/compliance/require-whistleblowing-manager"
import { RecordWhistleblowingNotice } from "@open-base/core/compliance/whistleblowing/application/record-whistleblowing-notice"
import { WhistleblowingNoticeRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-notice.repository"

// @authorization authenticated - 在籍する人の本人なら権限なしに、窓口と担当者を周知した記録の版を返し、通報の中身にも件数にも触れない
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await requireWhistleblowingEmployee(c)
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const whistleblowingNoticeRepository = new WhistleblowingNoticeRepository(context)
    const data = await whistleblowingNoticeRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と周知の記録の権限を検査し、人の本人だけが周知した日、方法、相手、要約、原本のハッシュを版で残し、取り消した記録には版を足さない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", WhistleblowingNoticeValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await requireWhistleblowingManager(c, "whistleblowing:notice:write")
    const context = withRevisionAccess(c, actor)
    const noticesRepository = new WhistleblowingNoticeRepository(context)
    const recordWhistleblowingNotice = new RecordWhistleblowingNotice(context, {
      noticesRepository,
    })
    const result = await recordWhistleblowingNotice.execute({
      ...command,
      key: key.data,
      context: { today: actor.today, decidedByHuman: actor.human },
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
