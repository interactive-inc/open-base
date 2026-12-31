import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import { HasPersonRevision } from "@open-base/core/external/person/interface/queries/has-person-revision"
import { HasInquiryCorrection } from "@open-base/core/support/inquiry/interface/queries/has-inquiry-correction"
import { privacyActionCommandSchema } from "@/api/http/compliance/privacy-action-command"
import { RecordPrivacyAction } from "@open-base/core/compliance/privacy/application/record-privacy-action"
import { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import { PrivacyActionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-action.repository"

const params = z.strictObject({ privacyRequest: z.uuid().lowercase() })
const querySchema = z.strictObject({
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と個人情報の請求の参照権限を検査し、請求が無ければ404を返し、開示、訂正、利用の停止、消去の引き渡しの参照と範囲だけを返して、読んだ識別子だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("privacy:read")
    const context = withRevisionAccess(c, actor)
    const { privacyRequest } = c.req.valid("param")
    const query = c.req.valid("query")
    const privacyRequestRepository = new PrivacyRequestRepository(context)
    const existing = await privacyRequestRepository.readState(privacyRequest)
    if (!existing) {
      throw new HTTPException(404, { message: "privacy_request_not_found" })
    }
    const privacyActionRepository = new PrivacyActionRepository(context)
    const data = await privacyActionRepository.list(privacyRequest, query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と個人情報の請求の参照と変更の権限を検査し、本人確認を済ませた終えていない請求に種類の合う対応だけを足し、訂正は所有する業務の公開操作で訂正した版が記録されていることを確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", privacyActionCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    if (command.request_id !== c.req.valid("param").privacyRequest) {
      throw new HTTPException(400, { message: "privacy_request_mismatch" })
    }
    const actor = await c.var.requireEmployedActor("privacy:write", "privacy:read")
    const context = withRevisionAccess(c, actor)
    const target = command.action.kind === "correction" ? command.action.target : null
    let isPersonRevisionRecorded = false
    if (target?.type === "person") {
      requireReadableFeature(c, actor, { key: "person", message: "person_reference_forbidden" })
      isPersonRevisionRecorded = await new HasPersonRevision(context).execute({
        id: target.person_id,
        revision: target.revision,
      })
    }
    let isEmployeeRevisionRecorded = false
    if (target?.type === "employee") {
      const found = await new ReadCompanyResources(c).findMany({
        organizationId: CompanyOrganizationIdValue.DEFAULT,
        types: ["employee"],
        ids: [target.employee_id],
        effectiveOn: c.var.businessDateOf(actor.now.toISOString()),
        includeEnded: true,
      })
      if (!found.ok) {
        throw new HTTPException(503, { message: "employee_directory_unavailable" })
      }
      // 会社の版は追記だけで、記録された版より前の版はすべて残っている。
      isEmployeeRevisionRecorded = found.resources.some(
        (resource) => resource.id === target.employee_id && resource.revision >= target.revision,
      )
    }
    let isInquiryCorrectionRecorded = false
    if (target?.type === "inquiry_entry") {
      requireReadableFeature(c, actor, { key: "inquiry", message: "inquiry_reference_forbidden" })
      isInquiryCorrectionRecorded = await new HasInquiryCorrection(context).execute({
        inquiryId: target.inquiry_id,
        entryId: target.entry_id,
        canReadEscalated: actor.permissionKeys.has("inquiry:escalated:read"),
      })
    }
    const requestsRepository = new PrivacyRequestRepository(context)
    const actionsRepository = new PrivacyActionRepository(context)
    const recordPrivacyAction = new RecordPrivacyAction(context, {
      requestsRepository,
      actionsRepository,
    })
    const result = await recordPrivacyAction.execute({
      ...command,
      key: key.data,
      isPersonRevisionRecorded,
      isEmployeeRevisionRecorded,
      isInquiryCorrectionRecorded,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
