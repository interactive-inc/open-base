import { zValidator } from "@hono/zod-validator"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { UpdateTeam } from "@open-base/core/company/organization/application/update-team"
import { z } from "zod"
import {
  CompanyApplicationNotFoundError,
  CompanyBodyInvalidError,
  CompanyDatabaseUnavailableError,
  CompanyQueryInvalidError,
} from "@/api/http/company/errors"
import { companyFactory } from "@/api/http/company/factory"
import { openUnitWrite } from "@/api/http/company/open-unit-write"
import { readUnitResponses } from "@/api/http/company/read-unit-responses"
import { teamSettingsSchema } from "@/api/http/company/team-settings.schema"
import { toHttpException } from "@/api/http/company/to-http-exception"

const paramSchema = z.object({ unit: z.string().min(1).max(128) })

// @authorization permission - company:read capabilityで集まりと一員を読む。見せないチームは、無い集まりと同じに返す
export const GET = companyFactory.createHandlers(
  zValidator("param", paramSchema, (validation) => {
    if (!validation.success) {
      throw new CompanyQueryInvalidError(validation.error)
    }
  }),
  async (context) => {
    if (context.env.DB === undefined) {
      throw new CompanyDatabaseUnavailableError()
    }
    const [unit] = await readUnitResponses(
      { env: { ...context.env, DB: context.env.DB }, var: context.var },
      { actor: context.var.companyActor, unitId: context.req.valid("param").unit },
    )
    if (unit === undefined) {
      throw new CompanyApplicationNotFoundError("unit_not_found", "集まりがありません")
    }

    return context.json(unit, 200)
  },
)

// @authorization permission - チームの持ち主か、org:writeを持つ人が設定を変える
export const PUT = companyFactory.createHandlers(
  zValidator("param", paramSchema, (validation) => {
    if (!validation.success) {
      throw new CompanyQueryInvalidError(validation.error)
    }
  }),
  zValidator("json", teamSettingsSchema, (validation) => {
    if (!validation.success) {
      throw new CompanyBodyInvalidError(validation.error)
    }
  }),
  async (context) => {
    const { actor, company, deps } = await openUnitWrite(context)
    const body = context.req.valid("json")
    const updateTeam = new UpdateTeam(company, deps)
    const result = await updateTeam.execute({
      actor,
      unitId: context.req.valid("param").unit,
      expectedVersion: body.expected_version,
      name: body.name,
      purpose: body.purpose,
      parentId: body.parent_id,
      isCharted: body.charted,
      isArchived: body.archived,
    })
    if (result instanceof CompanyOperationError) {
      throw toHttpException(result)
    }
    const [unit] = await readUnitResponses(company, { actor, unitId: result.id })

    return context.json(unit, 200)
  },
)
