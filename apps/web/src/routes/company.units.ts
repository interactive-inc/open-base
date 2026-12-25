import { zValidator } from "@hono/zod-validator"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { CreateTeam } from "@open-base/core/company/organization/application/create-team"
import { z } from "zod"
import {
  CompanyBodyInvalidError,
  CompanyDatabaseUnavailableError,
  CompanyIdempotencyKeyRequiredError,
} from "@/api/http/company/errors"
import { companyFactory } from "@/api/http/company/factory"
import { openUnitWrite } from "@/api/http/company/open-unit-write"
import { readUnitResponses } from "@/api/http/company/read-unit-responses"
import { teamInputSchema } from "@/api/http/company/team-input.schema"
import { toHttpException } from "@/api/http/company/to-http-exception"

// @authorization permission - company:read capabilityで集まりを読む。存在を見せないチームは一員と組織を管理する人にだけ返す
export const GET = companyFactory.createHandlers(async (context) => {
  if (context.env.DB === undefined) {
    throw new CompanyDatabaseUnavailableError()
  }
  const units = await readUnitResponses(
    { env: { ...context.env, DB: context.env.DB }, var: context.var },
    { actor: context.var.companyActor },
  )

  return context.json(
    {
      data: units.map((unit) => ({
        ...unit,
        members: undefined,
        member_count: unit.members.length,
      })),
    },
    200,
  )
})

// @authorization permission - company:read capabilityを持つ人がチームを作り、持ち主になる
export const POST = companyFactory.createHandlers(
  zValidator("json", teamInputSchema, (validation) => {
    if (!validation.success) {
      throw new CompanyBodyInvalidError(validation.error)
    }
  }),
  zValidator(
    "header",
    z.object({ "idempotency-key": z.string().regex(/^\S{1,200}$/) }),
    (validation) => {
      if (!validation.success) {
        throw new CompanyIdempotencyKeyRequiredError()
      }
    },
  ),
  async (context) => {
    const { actor, company, deps } = await openUnitWrite(context)
    const body = context.req.valid("json")
    const createTeam = new CreateTeam(company, deps)
    const result = await createTeam.execute({
      actor,
      idempotencyKey: context.req.valid("header")["idempotency-key"],
      name: body.name,
      purpose: body.purpose,
      parentId: body.parent_id,
      isPrivate: body.private,
      isUndisclosed: body.undisclosed,
      isCharted: body.charted,
    })
    if (result instanceof CompanyOperationError) {
      throw toHttpException(result)
    }
    const [unit] = await readUnitResponses(company, { actor, unitId: result.team.id })

    return context.json(unit, result.isCreated ? 201 : 200)
  },
)
