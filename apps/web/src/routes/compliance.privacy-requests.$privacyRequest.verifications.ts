import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { privacyFailure, preparePrivacyActor } from "@/api/http/prepare-privacy-actor"
import { privacyVerificationCommandSchema } from "@open-base/core/compliance/privacy/domain/privacy-command"
import { recordPrivacyVerification } from "@open-base/core/compliance/privacy/application/record-privacy-verification"
import { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import { PrivacyVerificationRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-verification.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ privacyRequest: z.uuid().lowercase() })
const querySchema = z.strictObject({
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と個人情報の請求の参照権限を検査し、請求が無ければ404を返し、読んだ本人確認の識別子だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", querySchema),
  async (c) => {
    const actor = await preparePrivacyActor(c, "privacy:read")
    const { privacyRequest } = c.req.valid("param")
    const query = c.req.valid("query")
    if (!(await new PrivacyRequestRepository(actor).readState(privacyRequest)))
      throw new HTTPException(404, { message: "privacy_request_not_found" })
    const data = await new PrivacyVerificationRepository(actor).list(privacyRequest, query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と個人情報の請求の参照と変更の権限を検査し、本人確認は人の本人のセッションに限り、終えた請求と代理人のいない請求の代理人の確認を拒否し、読んだ請求の版を同じバッチで確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", privacyVerificationCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    if (command.request_id !== c.req.valid("param").privacyRequest)
      throw new HTTPException(400, { message: "privacy_request_mismatch" })
    const actor = await preparePrivacyActor(c, "privacy:write")
    const result = await recordPrivacyVerification(
      {
        requests: new PrivacyRequestRepository(actor),
        verifications: new PrivacyVerificationRepository(actor),
      },
      command,
      key.data,
      { now: actor.now, recordedByHuman: actor.human },
    )
    if (typeof result === "string") privacyFailure(result)
    return c.json(result)
  },
)
