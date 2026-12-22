import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { PrivacyProvisionValue } from "@open-base/core/compliance/privacy/domain/values/privacy-provision.value"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { PrivacyReferences } from "@/api/http/compliance/privacy-references"
import { RecordPrivacyProvision } from "@open-base/core/compliance/privacy/application/record-privacy-provision"
import { PrivacyProvisionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-provision.repository"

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
    organization_id: uuid,
    direction: z.enum(["provided", "received"]).optional(),
  })
  .refine((query) => !query.history || query.id !== undefined)

// @authorization permission - 在籍と提供の記録の参照権限を検査し、本人、相手、向きで絞り、名前では検索させず、読んだ識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("privacy:provision:read")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const privacyProvisionRepository = new PrivacyProvisionRepository(context)
    const data = await privacyProvisionRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と提供の記録の参照と変更の権限を検査し、相手と本人を各所有者の公開操作とCompanyの名簿で確かめ、記録の作り方と根拠を法の記録事項に照らし、保存の期限を計算して残す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", PrivacyProvisionValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor(
      "privacy:provision:write",
      "privacy:provision:read",
    )
    const today = c.var.businessDateOf(actor.now.toISOString())
    const references = new PrivacyReferences(c, actor, today)
    const context = withRevisionAccess(c, actor)
    const provisionsRepository = new PrivacyProvisionRepository(context)
    const recordPrivacyProvision = new RecordPrivacyProvision(context, {
      provisionsRepository,
      today,
      checkReferences: references.checkReferences,
    })
    const result = await recordPrivacyProvision.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
