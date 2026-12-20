import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareShareholderActor, shareholderFailure } from "@/api/http/prepare-shareholder-actor"
import { shareholderLinkCommandSchema } from "@open-base/core/governance/shareholder/domain/shareholder-command"
import { saveShareholderLink } from "@open-base/core/governance/shareholder/application/save-shareholder-link"
import { ShareholderRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder.repository"
import { ShareholderLinkRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-link.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ shareholder: z.uuid().lowercase() })

// @authorization permission - 在籍と株主名簿の参照と結び付けの権限を検査し、人の本人だけが記載と社外の人物か組織との結び付けを根拠とともに記録し、相手の機能と参照の権限を確かめ、相手が記録されていることを保存と同じバッチで確かめ、記載の値は変えない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", shareholderLinkCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    if (command.shareholder_id !== c.req.valid("param").shareholder)
      throw new HTTPException(400, { message: "shareholder_mismatch" })
    const actor = await prepareShareholderActor(c, "shareholder:link")
    const result = await saveShareholderLink(
      {
        shareholders: new ShareholderRepository(actor),
        links: new ShareholderLinkRepository(actor),
      },
      command,
      key.data,
      actor.link,
    )
    if (typeof result === "string") shareholderFailure(result)
    return c.json(result)
  },
)
