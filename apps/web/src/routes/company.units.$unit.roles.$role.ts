import { zValidator } from "@hono/zod-validator"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { BindGroupRole } from "@open-base/core/system/authorization/application/bind-group-role"
import { RevokeGroupRole } from "@open-base/core/system/authorization/application/revoke-group-role"
import { IamRoleIdValue } from "@open-base/core/system/authorization/domain/values/iam-role-id.value"
import { GroupRoleBindingRepository } from "@open-base/core/system/authorization/infrastructure/repositories/group-role-binding.repository"
import { SystemRoleCatalogRepository } from "@open-base/core/system/authorization/infrastructure/repositories/system-role-catalog.repository"
import { z } from "zod"
import {
  CompanyAccessDeniedError,
  CompanyApplicationNotFoundError,
  CompanyQueryInvalidError,
} from "@/api/http/company/errors"
import { readUnitResponses } from "@/api/http/company/read-unit-responses"
import { factory } from "@/api/http/factory"
import { toHttpException } from "@/lib/to-http-exception"

const paramSchema = z.object({
  unit: z.string().min(1).max(128),
  role: z.custom<IamRoleIdValue["value"]>((value) => IamRoleIdValue.isValid(value)),
})

// @authorization permission iam:write - 部署かチームにロールを付ける。自分の持たない権限を含むロールと、ロールを割り当てられるロールは断る
export const PUT = factory.createHandlers(
  zValidator("param", paramSchema, (validation) => {
    if (!validation.success) {
      throw new CompanyQueryInvalidError(validation.error)
    }
  }),
  async (context) => {
    if (!context.var.permissions.has("system:admin") && !context.var.permissions.has("iam:write")) {
      throw new CompanyAccessDeniedError()
    }
    const param = context.req.valid("param")
    const [unit] = await readUnitResponses(context, {
      actor: context.var.companyActor,
      unitId: param.unit,
    })
    if (unit === undefined) {
      throw new CompanyApplicationNotFoundError("unit_not_found", "集まりがありません")
    }
    const system = withRevisionAccess(
      { env: context.env, var: context.var },
      await context.var.requireCompanyAccess({ permission: "iam:write" }),
    )
    const bindings = new GroupRoleBindingRepository(system)
    const roles = new SystemRoleCatalogRepository(system)
    const bindGroupRole = new BindGroupRole(system, { bindings, roles })
    const binding = await bindGroupRole.execute({ groupId: unit.id, roleId: param.role })
    if (binding instanceof Error) {
      throw toHttpException(binding)
    }

    return context.json(
      {
        unit_id: binding.groupId,
        role_id: binding.roleId,
        created_at: binding.createdAt.toISOString(),
      },
      200,
    )
  },
)

// @authorization permission iam:write - 部署かチームからロールを外す。付いていなければ何もしない
export const DELETE = factory.createHandlers(
  zValidator("param", paramSchema, (validation) => {
    if (!validation.success) {
      throw new CompanyQueryInvalidError(validation.error)
    }
  }),
  async (context) => {
    if (!context.var.permissions.has("system:admin") && !context.var.permissions.has("iam:write")) {
      throw new CompanyAccessDeniedError()
    }
    const param = context.req.valid("param")
    const system = withRevisionAccess(
      { env: context.env, var: context.var },
      await context.var.requireCompanyAccess({ permission: "iam:write" }),
    )
    const bindings = new GroupRoleBindingRepository(system)
    const revokeGroupRole = new RevokeGroupRole(system, { bindings })
    const binding = await revokeGroupRole.execute({ groupId: param.unit, roleId: param.role })
    if (binding instanceof Error) {
      throw toHttpException(binding)
    }

    return context.body(null, 204)
  },
)
