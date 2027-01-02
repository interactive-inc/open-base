import { creditLimitInputSchema } from "@/api/http/external/credit-limit-input"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { readRequestSubmission } from "@/api/http/read-request-submission"
import { RecordCreditLimit } from "@open-base/core/external/credit-limit/application/record-credit-limit"
import { CreditLimitRepository } from "@open-base/core/external/credit-limit/infrastructure/repositories/credit-limit.repository"
import { IsCustomerVersionCurrent } from "@open-base/core/external/counterparty/interface/queries/is-customer-version-current"

const querySchema = catalogQuerySchema
  .safeExtend({
    counterparty_id: z.uuid().lowercase().optional(),
    status: z.enum(["requested", "approved", "withdrawn"]).optional(),
    review_by: z.iso.date().optional(),
  })
  .refine((q) => !q.review_by || (!q.history && (!q.status || q.status === "approved")))

// @authorization permission - 在籍と、限度額の参照権限か申請の権限を検査し、参照権限の無い人には自分の申請だけを返して、読んだ識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const canReadAll = c.var.session?.hasPermission("credit_limit:read") === true
    const actor = await c.var.requireEmployedActor(
      canReadAll ? "credit_limit:read" : "credit_limit:request",
    )
    const query = c.req.valid("query")
    if (query.review_by && !canReadAll) {
      throw new HTTPException(403, { message: "credit_limit_review_forbidden" })
    }
    const creditLimitRepository = new CreditLimitRepository(withRevisionAccess(c, actor))
    const data = await creditLimitRepository.list({
      ...query,
      review: query.review_by
        ? { on: c.var.businessDateOf(actor.now.toISOString()), by: query.review_by }
        : undefined,
      requested_by: canReadAll ? undefined : actor.accountId,
    })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍を検査し、申請と取り下げには申請の権限を、承認の記録には変更権限と参照権限を求める。参照権限の無い人にはほかの人の申請を無いものとして断り、承認の記録は申請した人以外のSystemの承認を求める
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", creditLimitInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor =
      command.status === "approved"
        ? await c.var.requireEmployedActor("credit_limit:write", "credit_limit:read")
        : await c.var.requireEmployedActor("credit_limit:request")
    if (command.status === "requested") {
      requireReadableFeature(c, actor, {
        key: "counterparty",
        message: "counterparty_reference_forbidden",
      })
    }
    const context = withRevisionAccess(c, actor)
    const creditLimitRepository = new CreditLimitRepository(context)
    const recordCreditLimit = new RecordCreditLimit(context, { creditLimitRepository })
    const result = await recordCreditLimit.execute({
      ...command,
      key: key.data,
      accountId: actor.accountId,
      canReadAll: actor.permissionKeys.has("credit_limit:read"),
      waivesApproval: false,
      procedure: c.env.CREDIT_LIMIT_APPROVAL_PROCEDURE,
      submission: await readRequestSubmission(c, {
        number: command.application_number,
        procedure: c.env.CREDIT_LIMIT_APPROVAL_PROCEDURE,
      }),
      isCounterpartyCurrent:
        command.status === "requested" &&
        (await new IsCustomerVersionCurrent(context).execute({
          id: command.counterparty_id,
          revision: command.counterparty_revision,
          name: command.counterparty_name,
        })),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
