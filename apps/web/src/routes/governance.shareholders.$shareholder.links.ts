import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { ShareholderSubject } from "@/api/http/governance/shareholder-subject"
import { ShareholderLinkValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-link.value"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { RecordShareholderLink } from "@open-base/core/governance/shareholder/application/record-shareholder-link"
import { ShareholderRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder.repository"
import { ShareholderLinkRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-link.repository"

const params = z.strictObject({ shareholder: z.uuid().lowercase() })

// @authorization permission - 在籍と株主名簿の参照と結び付けの権限を検査し、人の本人だけが記載と社外の人物か組織との結び付けを根拠とともに記録し、相手の機能と参照の権限を確かめ、相手が記録されていることを保存と同じバッチで確かめ、記載の値は変えない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", ShareholderLinkValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    if (command.shareholder_id !== c.req.valid("param").shareholder) {
      throw new HTTPException(400, { message: "shareholder_mismatch" })
    }
    const actor = await c.var.requireEmployedActor("shareholder:link", "shareholder:read")
    c.var.businessDateOf(actor.now.toISOString())

    const shareholderSubject = new ShareholderSubject(c, actor)
    const context = withRevisionAccess(c, actor)
    const shareholdersRepository = new ShareholderRepository(context)
    const linksRepository = new ShareholderLinkRepository(context)
    const recordShareholderLink = new RecordShareholderLink(context, {
      shareholdersRepository,
      linksRepository,
      decidedByHuman: shareholderSubject.decidedByHuman,
      checkSubject: shareholderSubject.checkSubject,
    })
    const result = await recordShareholderLink.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
