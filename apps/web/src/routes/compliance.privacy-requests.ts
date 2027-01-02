import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { privacyRequestInputSchema } from "@/api/http/compliance/privacy-request-input"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { readRequestSubmission } from "@/api/http/read-request-submission"
import { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { RecordPrivacyRequest } from "@open-base/core/compliance/privacy/application/record-privacy-request"
import { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"

const uuid = z.uuid().lowercase().optional()
const querySchema = z
  .strictObject({
    id: uuid,
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    person_id: uuid,
    employee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .optional(),
    kind: privacyRequestInputSchema.shape.kind.optional(),
    status: privacyRequestInputSchema.shape.status.optional(),
  })
  .refine((query) => !query.history || query.id !== undefined)

// @authorization permission - 在籍と個人情報の請求の参照権限を検査し、名前や範囲では検索させず、読んだ識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("privacy:read")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const privacyRequestRepository = new PrivacyRequestRepository(context)
    const data = await privacyRequestRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と個人情報の請求の参照と変更の権限を検査し、請求者を各所有者の公開操作で確かめ、終える版は人の本人に限り、対応済みは本人確認の後に、拒否と一部の対応はSystemの承認を照合して記録する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", privacyRequestInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("privacy:write", "privacy:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    const isFirst = command.expected_revision === 0
    if (isFirst && command.requester.type === "person") {
      requireReadableFeature(c, actor, { key: "person", message: "person_reference_forbidden" })
    }
    const isRequesterEmployeeKnown =
      isFirst &&
      command.requester.type === "employee" &&
      (await c.var.employees.exists(command.requester.employee_id, today))
    const context = withRevisionAccess(c, actor)
    const isRequesterPersonKnown =
      isFirst &&
      command.requester.type === "person" &&
      (await new IsKnownPerson(context).execute({ id: command.requester.person_id }))
    const requestsRepository = new PrivacyRequestRepository(context)
    const recordPrivacyRequest = new RecordPrivacyRequest(context, {
      requestsRepository,
    })
    const result = await recordPrivacyRequest.execute({
      ...command,
      key: key.data,
      now: actor.now,
      decidedByHuman: c.var.resolveOperationPrincipal() === "human",
      procedure: c.env.PRIVACY_REQUEST_APPROVAL_PROCEDURE,
      submission: await readRequestSubmission(c, {
        number: command.response?.application_number ?? null,
        procedure: c.env.PRIVACY_REQUEST_APPROVAL_PROCEDURE,
      }),
      isRequesterPersonKnown,
      isRequesterEmployeeKnown,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
