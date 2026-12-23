import { CompanySessionValue } from "@open-base/core/company/workforce/domain/values/company-session.value"
import type { HonoEnv } from "@/bindings"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import type { SystemAccountId } from "@open-base/core/company/kernel/domain/values/system-account-id.value"
import { ResolveLiveEmployeeAccess } from "@open-base/core/company/workforce/interface/queries/resolve-live-employee-access"
import { ReadAccountEmployeeLink } from "@open-base/core/company/profile/interface/queries/read-account-employee-link"
import { ResolveAccountEmployeeLink } from "@open-base/core/company/profile/interface/queries/resolve-account-employee-link"
import { UnauthorizedError } from "@/lib/errors"
import { createMiddleware } from "hono/factory"
import { authenticateSystemBearer } from "@/api/http/auth/authenticate-system-bearer"

/**
 * Bearer トークンを検証し、本人と権限を c.var.session に載せる。
 * 権限は JWT に載せず毎回 DB 解決する(改竄面の排除・即時失効)。
 * tokenVersion 不一致・account 非 active・employee retired は即 401。
 */
export const verifyBearer = createMiddleware<HonoEnv>(async (c, next) => {
  await authenticateSystemBearer(c)
  const accountId = c.var.userId
  const workforceAccountId = WorkforceIdValue.restoreOpaque("system_account", accountId)
  const resolveAccountEmployeeLink = new ResolveAccountEmployeeLink(
    new ReadAccountEmployeeLink(c),
    {
      evaluate: async (candidate: SystemAccountId) => ({
        ok: true as const,
        eligible: candidate === workforceAccountId,
      }),
    },
  )
  const account = await resolveAccountEmployeeLink.execute({
    query: { kind: "by_account", accountId: workforceAccountId },
  })
  if (account.kind === "unavailable" || account.kind === "invalid_link") {
    throw new UnauthorizedError("account authentication is unavailable")
  }
  if (account.kind !== "found") {
    throw new UnauthorizedError("account not found")
  }

  const employeeAccess = new ResolveLiveEmployeeAccess(c)
  const access = await employeeAccess.resolveLiveEmployeeAccess(account.link.employeeId)
  if (access === null || access instanceof Error) {
    throw new UnauthorizedError("employee is unavailable")
  }

  c.set(
    "session",
    new CompanySessionValue({
      accountId,
      employeeId: account.link.employeeId,
      employmentStatus: access.status,
      permissions: c.var.permissions,
      roleKeys: (c.var.roleKeys ?? []).map((key) => key.replace(/^company:/, "")),
    }),
  )

  await next()
})
