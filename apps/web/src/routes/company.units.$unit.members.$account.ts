import { zValidator } from "@hono/zod-validator"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { ChangeTeamMember } from "@open-base/core/company/organization/application/change-team-member"
import { DeleteTeamMember } from "@open-base/core/company/organization/application/delete-team-member"
import { ReadGroupRoleBindings } from "@open-base/core/system/authorization/interface/queries/read-group-role-bindings"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { SystemAccountDirectory } from "@open-base/core/system/identity/interface/queries/system-account-directory"
import { z } from "zod"
import {
  CompanyBodyInvalidError,
  CompanyQueryInvalidError,
  CompanyReadUnavailableError,
} from "@/api/http/company/errors"
import { companyFactory } from "@/api/http/company/factory"
import { openUnitWrite } from "@/api/http/company/open-unit-write"
import { readUnitResponses } from "@/api/http/company/read-unit-responses"
import { toHttpException } from "@/api/http/company/to-http-exception"

const paramSchema = z.object({
  unit: z.string().min(1).max(128),
  account: z.custom<AccountIdValue["value"]>((value) => AccountIdValue.isValid(value)),
})

// @authorization permission - チームの持ち主かorg:writeを持つ人が一員を決める。既定の置き場は本人も選べる。ロールの付いたチームに自分は足せない
export const PUT = companyFactory.createHandlers(
  zValidator("param", paramSchema, (validation) => {
    if (!validation.success) {
      throw new CompanyQueryInvalidError(validation.error)
    }
  }),
  zValidator(
    "json",
    z.strictObject({ role: z.enum(["owner", "member"]), records_by_default: z.boolean() }),
    (validation) => {
      if (!validation.success) {
        throw new CompanyBodyInvalidError(validation.error)
      }
    },
  ),
  async (context) => {
    const { actor, company, deps } = await openUnitWrite(context)
    const param = context.req.valid("param")
    const body = context.req.valid("json")
    const account = await new SystemAccountDirectory(company).find(param.account)
    if (account instanceof Error) {
      throw new CompanyReadUnavailableError(account)
    }
    const roles = await new ReadGroupRoleBindings(company).execute({ groupId: param.unit })
    if (roles instanceof Error) {
      throw new CompanyReadUnavailableError(roles)
    }
    const changeTeamMember = new ChangeTeamMember(company, deps)
    const result = await changeTeamMember.execute({
      actor,
      unitId: param.unit,
      accountId: param.account,
      isActiveAccount: account?.status === "active",
      hasRoles: roles.length > 0,
      role: body.role,
      recordsByDefault: body.records_by_default,
    })
    if (result instanceof CompanyOperationError) {
      throw toHttpException(result)
    }
    const [unit] = await readUnitResponses(company, { actor, unitId: result.id })

    return context.json(unit, 200)
  },
)

// @authorization permission - チームの持ち主かorg:writeを持つ人が一員を外す。本人は抜けられる
export const DELETE = companyFactory.createHandlers(
  zValidator("param", paramSchema, (validation) => {
    if (!validation.success) {
      throw new CompanyQueryInvalidError(validation.error)
    }
  }),
  async (context) => {
    const { actor, company, deps } = await openUnitWrite(context)
    const param = context.req.valid("param")
    const deleteTeamMember = new DeleteTeamMember(company, deps)
    const result = await deleteTeamMember.execute({
      actor,
      unitId: param.unit,
      accountId: param.account,
    })
    if (result instanceof CompanyOperationError) {
      throw toHttpException(result)
    }

    return context.body(null, 204)
  },
)
