import { readRequestSubmission } from "@/api/http/read-request-submission"
import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { IsPartyActive } from "@open-base/core/external/counterparty/interface/queries/is-party-active"
import { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { IsCustomerVersionCurrent } from "@open-base/core/external/counterparty/interface/queries/is-customer-version-current"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { contractInputSchema } from "@/api/http/commerce/contract-input"
import { RecordContract } from "@open-base/core/commerce/contract/application/record-contract"
import { ContractRepository } from "@open-base/core/commerce/contract/infrastructure/repositories/contract.repository"

const querySchema = catalogQuerySchema
  .safeExtend({
    status: z.enum(["draft", "active", "terminated", "voided"]).optional(),
    owner_employee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .optional(),
    concluded_from: z.iso.date().optional(),
    concluded_to: z.iso.date().optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    min_amount_minor: z.coerce.number().int().nonnegative().optional(),
    max_amount_minor: z.coerce.number().int().nonnegative().optional(),
    due_from: z.iso.date().optional(),
    due_by: z.iso.date().optional(),
  })
  .refine(
    (query) =>
      !query.concluded_from || !query.concluded_to || query.concluded_from <= query.concluded_to,
  )
  .refine(
    (query) =>
      (query.min_amount_minor === undefined && query.max_amount_minor === undefined) ||
      (query.currency !== undefined &&
        (query.min_amount_minor ?? 0) <= (query.max_amount_minor ?? Number.MAX_SAFE_INTEGER)),
  )
  .refine((query) => !query.due_from || !query.due_by || query.due_from <= query.due_by)

// @authorization permission - 在籍と契約台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("contract:read")
    const context = withRevisionAccess(c, actor)
    const repository = new ContractRepository(context)
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と契約台帳の変更権限を検査し、取引先の参照権限と利用中の版を確かめ、原本の添付を版の追記と同じバッチで紐付ける。担当の従業員は、変えるときに在籍を確かめる。相手の担当を書いた版だけ、社外の人物の参照権限と記録を確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", contractInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("contract:write", "contract:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    const checksCounterparty =
      command.change.type !== "terminated" && command.change.type !== "voided"
    if (checksCounterparty) {
      requireReadableFeature(c, actor, {
        key: "counterparty",
        message: "counterparty_reference_forbidden",
      })
    }
    if (typeof command.counterparty_person_id === "string") {
      requireReadableFeature(c, actor, { key: "person", message: "person_reference_forbidden" })
    }
    const context = withRevisionAccess(c, actor)
    const repository = new ContractRepository(context)
    const recordContract = new RecordContract(context, {
      contractRepository: repository,
    })
    const result = await recordContract.execute({
      ...command,
      accountId: actor.accountId,
      procedure: c.env.CONTRACT_APPROVAL_PROCEDURE,
      submission: await readRequestSubmission(c, {
        procedure: c.env.CONTRACT_APPROVAL_PROCEDURE,
        number: command.application_number ?? null,
      }),
      key: key.data,
      isCounterpartyActive:
        checksCounterparty &&
        (await new IsPartyActive(context).execute({
          id: command.counterparty_id,
          role: command.counterparty_role,
          date: today,
        })),
      isCounterpartyCurrent:
        checksCounterparty &&
        (await new IsCustomerVersionCurrent(context).execute({
          id: command.counterparty_id,
          revision: command.counterparty_revision,
          name: command.counterparty_name,
        })),
      isOwnerActive:
        command.owner_employee_id !== null &&
        (await c.var.employees.allActiveOn([command.owner_employee_id], today)),
      isCounterpartyPersonKnown:
        typeof command.counterparty_person_id === "string" &&
        (await new IsKnownPerson(context).execute({ id: command.counterparty_person_id })),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
