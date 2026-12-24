import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import {
  CompanyAccessDeniedError,
  CompanyAuthenticationRequiredError,
  CompanyReadUnavailableError,
} from "@/api/http/company/errors"
import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"
import { PrepareChangeAudit } from "@open-base/core/system/audit/interface/operations/prepare-change-audit"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"

/**
 * 会社の台帳と人事発令へ書く主体。認証で読んだ権限が今も同じことを確かめ、同じ確かめを保存のバッチの先頭にも並べて、
 * 変更をSystemの監査に残す。どの資格で何ができるかは、それぞれの操作が決める。
 *
 * `authorization` は監査に残す、変更を許した資格。省くと、この主体が持つ会社の資格を全て残す。
 */
export async function requireCompanyAccess(
  c: Context<HonoEnv>,
  authorization?: Readonly<Record<string, unknown>>,
): Promise<RevisionAccess> {
  const session = c.var.session
  const authentication = c.var.bearerReadAuthentication
  const now = c.var.now()
  if (!session || !authentication || authentication.accountId !== session.accountId) {
    throw new CompanyAuthenticationRequiredError()
  }
  const authorizeSystemRead = new AuthorizeSystemRead(c)
  const proof = await authorizeSystemRead.execute({ authentication, at: now })
  if (proof instanceof Error) {
    throw new CompanyReadUnavailableError(proof)
  }
  if (
    proof === null ||
    proof.permissionKeys.size !== c.var.permissions.size ||
    [...proof.permissionKeys].some((key) => !c.var.permissions.has(key))
  ) {
    throw new CompanyAccessDeniedError()
  }
  const guards = proof.assertions(now)
  if (guards instanceof Error) {
    throw new CompanyReadUnavailableError(guards)
  }
  const requestAudit = c.var.auditContext
  const changeAudit = new PrepareChangeAudit(c)
  return {
    employeeId: session.employeeId,
    guards,
    accountId: session.accountId,
    requestId: requestAudit.requestId,
    now,
    disclose: async () => {},
    audit: (change) =>
      changeAudit.execute({
        actorAccountId: session.accountId,
        authorization: authorization ?? {
          capabilities: c.var.companyActor?.capabilities,
          permissions: c.var.companyActor?.permissions,
        },
        change,
        request: {
          actorEmployeeId: session.employeeId,
          requestId: requestAudit.requestId,
          clientName: requestAudit.clientName,
          clientIp: requestAudit.clientIp,
          externalRequestId: requestAudit.externalRequestId,
        },
        occurredAt: now,
      }),
  }
}
