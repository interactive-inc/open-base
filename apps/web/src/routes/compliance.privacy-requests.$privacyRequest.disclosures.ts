import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { PrivacyRecordOwnersGateway } from "@/api/http/compliance/privacy-record-owners"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { ReadShareholdersLinkedTo } from "@open-base/core/governance/shareholder/interface/queries/read-shareholders-linked-to"
import { ReadShareholder } from "@open-base/core/governance/shareholder/interface/queries/read-shareholder"
import { PrivacyProvisionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-provision.repository"
import { privacyDisclosureCommandSchema } from "@/api/http/compliance/privacy-disclosure-command"
import { RecordPrivacyDisclosure } from "@open-base/core/compliance/privacy/application/record-privacy-disclosure"
import { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import { PrivacyActionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-action.repository"

const params = z.strictObject({ privacyRequest: z.uuid().lowercase() })

// @authorization permission - 在籍と個人情報の請求の参照と開示の権限を検査し、本人確認を済ませた開示の請求に限り、問い合わせは問い合わせの機能と開示の権限で、提供の記録は提供の記録の参照権限で、株主名簿の記載は株主名簿の機能と個人の株主の情報の参照権限で請求者の人物に結び付いた記載だけを書き出し、書き出しを監査して識別子と版だけを記録に残す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", privacyDisclosureCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    if (command.request_id !== c.req.valid("param").privacyRequest) {
      throw new HTTPException(400, { message: "privacy_request_mismatch" })
    }
    const actor = await c.var.requireEmployedActor("privacy:disclose", "privacy:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    if (
      command.sources.includes("provision") &&
      !actor.permissionKeys.has("privacy:provision:read")
    ) {
      throw new HTTPException(403, { message: "privacy_provision_reference_forbidden" })
    }
    if (command.sources.includes("shareholder")) {
      const message = "shareholder_reference_forbidden"
      requireReadableFeature(c, actor, { key: "shareholder", message })
      if (!actor.permissionKeys.has("shareholder:personal:read")) {
        throw new HTTPException(403, { message })
      }
    }
    if (command.sources.includes("inquiry")) {
      const message = "inquiry_reference_forbidden"
      requireReadableFeature(c, actor, { key: "inquiry", message })
      if (!actor.permissionKeys.has("inquiry:disclose")) {
        throw new HTTPException(403, { message })
      }
    }
    const context = withRevisionAccess(c, actor)
    const requestsRepository = new PrivacyRequestRepository(context)
    const actionsRepository = new PrivacyActionRepository(context)
    const provisionsRepository = new PrivacyProvisionRepository(context)
    const recordPrivacyDisclosure = new RecordPrivacyDisclosure(context, {
      requestsRepository,
      actionsRepository,
      provisionsRepository,
      readShareholdersLinkedTo: new ReadShareholdersLinkedTo(context),
      readShareholder: new ReadShareholder(context),
      recordOwners: new PrivacyRecordOwnersGateway(c, actor, today),
    })
    const result = await recordPrivacyDisclosure.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
