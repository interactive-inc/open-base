import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { privacyFailure, preparePrivacyActor } from "@/api/http/prepare-privacy-actor"
import { privacyErasureCommandSchema } from "@open-base/core/compliance/privacy/domain/privacy-command"
import { handOffPrivacyErasure } from "@open-base/core/compliance/privacy/application/hand-off-privacy-erasure"
import { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import { PrivacyActionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-action.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ privacyRequest: z.uuid().lowercase() })

// @authorization permission - 在籍と個人情報の請求の参照と消去の権限を検査し、本人確認を済ませた消去と利用停止の請求に限り、従業員はSystemの個人データの消去の申請（personal_data:erase をSystem operationが検査）に、問い合わせは問い合わせの機能と消去の権限で問い合わせの消去に渡し、株主名簿の記載は株主名簿の機能と個人の株主の情報の参照権限で請求者の人物に結び付いていることを確かめて名簿に残す義務の理由を残し、直接は消さずに結果と消せない理由を記録する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", privacyErasureCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    if (command.request_id !== c.req.valid("param").privacyRequest)
      throw new HTTPException(400, { message: "privacy_request_mismatch" })
    const actor = await preparePrivacyActor(c, "privacy:erase")
    const result = await handOffPrivacyErasure(
      {
        requests: new PrivacyRequestRepository(actor),
        actions: new PrivacyActionRepository(actor),
      },
      command,
      key.data,
      actor.erasure,
    )
    if (typeof result === "string") privacyFailure(result)
    return c.json(result)
  },
)
