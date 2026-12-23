import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { privacyActionRules } from "@open-base/core/compliance/privacy/lib/privacy-action-rules"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { PrivacyRecordOwnersGateway } from "@/api/http/compliance/privacy-record-owners"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { PrivacyShareholderLinkAdapter } from "@open-base/core/compliance/privacy/infrastructure/adapters/privacy-shareholder-link.adapter"
import { HandOffPrivacyErasure } from "@open-base/core/compliance/privacy/application/hand-off-privacy-erasure"
import { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import { PrivacyActionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-action.repository"

const params = z.strictObject({ privacyRequest: z.uuid().lowercase() })

// @authorization permission - 在籍と個人情報の請求の参照と消去の権限を検査し、本人確認を済ませた消去と利用停止の請求に限り、従業員はSystemの個人データの消去の申請（personal_data:erase をSystem operationが検査）に、問い合わせは問い合わせの機能と消去の権限で問い合わせの消去に渡し、株主名簿の記載は株主名簿の機能と個人の株主の情報の参照権限で請求者の人物に結び付いていることを確かめて名簿に残す義務の理由を残し、直接は消さずに結果と消せない理由を記録する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", privacyActionRules.privacyErasureCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    if (command.request_id !== c.req.valid("param").privacyRequest) {
      throw new HTTPException(400, { message: "privacy_request_mismatch" })
    }
    const actor = await c.var.requireEmployedActor("privacy:erase", "privacy:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    const owner = command.blocked === null ? command.target.type : null
    if (owner === "shareholder") {
      const message = "shareholder_reference_forbidden"
      requireReadableFeature(c, actor, { key: "shareholder", message })
      if (!actor.permissionKeys.has("shareholder:personal:read")) {
        throw new HTTPException(403, { message })
      }
    }
    if (owner === "inquiry") {
      const message = "inquiry_reference_forbidden"
      requireReadableFeature(c, actor, { key: "inquiry", message })
      if (!actor.permissionKeys.has("inquiry:erase")) {
        throw new HTTPException(403, { message })
      }
    }
    const context = withRevisionAccess(c, actor)
    const requestsRepository = new PrivacyRequestRepository(context)
    const actionsRepository = new PrivacyActionRepository(context)
    const handOffPrivacyErasure = new HandOffPrivacyErasure(context, {
      requestsRepository,
      actionsRepository,
      shareholderLinkAdapter: new PrivacyShareholderLinkAdapter(context),
      recordOwners: new PrivacyRecordOwnersGateway(c, actor, today),
    })
    const result = await handOffPrivacyErasure.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
