import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { privacyFailure, preparePrivacyActor } from "@/api/http/prepare-privacy-actor"
import {
  PRIVACY_REQUEST_KINDS,
  PRIVACY_REQUEST_STATUSES,
  privacyRequestCommandSchema,
} from "@open-base/core/compliance/privacy/domain/privacy-command"
import { savePrivacyRequest } from "@open-base/core/compliance/privacy/application/save-privacy-request"
import { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"

const factory = createFactory<HonoEnv>()
const uuid = z.uuid().lowercase().optional()
const querySchema = z
  .strictObject({
    id: uuid,
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    person_id: uuid,
    employee_id: uuid,
    kind: z.enum(PRIVACY_REQUEST_KINDS).optional(),
    status: z.enum(PRIVACY_REQUEST_STATUSES).optional(),
  })
  .refine((query) => !query.history || query.id !== undefined)

// @authorization permission - 在籍と個人情報の請求の参照権限を検査し、名前や範囲では検索させず、読んだ識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await preparePrivacyActor(c, "privacy:read")
    const query = c.req.valid("query")
    const data = await new PrivacyRequestRepository(actor).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と個人情報の請求の参照と変更の権限を検査し、請求者を各所有者の公開操作で確かめ、終える版は人の本人に限り、対応済みは本人確認の後に、拒否と一部の対応はSystemの承認を照合して記録する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", privacyRequestCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await preparePrivacyActor(c, "privacy:write")
    const result = await savePrivacyRequest(
      { requests: new PrivacyRequestRepository(actor) },
      command,
      key.data,
      actor.request,
    )
    if (typeof result === "string") privacyFailure(result)
    return c.json(result)
  },
)
