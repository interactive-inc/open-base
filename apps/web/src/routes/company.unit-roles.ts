import { zValidator } from "@hono/zod-validator"
import { ReadUnits } from "@open-base/core/company/organization/interface/queries/read-units"
import { ReadGroupRoleBindings } from "@open-base/core/system/authorization/interface/queries/read-group-role-bindings"
import { z } from "zod"
import {
  CompanyAccessDeniedError,
  CompanyQueryInvalidError,
  CompanyReadUnavailableError,
} from "@/api/http/company/errors"
import { factory } from "@/api/http/factory"

// @authorization permission iam:read - 部署とチームに付いたロールを読む。見えない集まりは名前を返さない
export const GET = factory.createHandlers(
  zValidator(
    "query",
    z.object({ unit_id: z.string().min(1).max(128).optional() }),
    (validation) => {
      if (!validation.success) {
        throw new CompanyQueryInvalidError(validation.error)
      }
    },
  ),
  async (context) => {
    if (!context.var.permissions.has("system:admin") && !context.var.permissions.has("iam:read")) {
      throw new CompanyAccessDeniedError()
    }
    const unitId = context.req.valid("query").unit_id
    const bindings = await new ReadGroupRoleBindings(context).execute({ groupId: unitId })
    if (bindings instanceof Error) {
      throw new CompanyReadUnavailableError(bindings)
    }
    const actor = context.var.companyActor
    const units = actor?.canUseUnits()
      ? await new ReadUnits(context).execute({ actor, unitId })
      : []
    if (units instanceof Error) {
      throw new CompanyReadUnavailableError(units)
    }
    const names = new Map(units.map((unit) => [unit.id, unit.name]))

    return context.json(
      {
        data: bindings.map((binding) => ({
          unit_id: binding.groupId,
          unit_name: names.get(binding.groupId) ?? null,
          role_id: binding.roleId,
          role_key: binding.roleKey,
          role_name: binding.roleName,
          created_at: binding.createdAt.toISOString(),
        })),
      },
      200,
    )
  },
)
