import type { Bindings } from "@/bindings"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"
import { ListSystemPermissionHolderAccounts } from "@open-base/core/system/authorization/interface/queries/list-system-permission-holder-accounts"
import { PrepareSystemNotification } from "@open-base/core/system/notification/interface/operations/prepare-system-notification"
import { CreditLimitRepository } from "@open-base/core/external/credit-limit/infrastructure/repositories/credit-limit.repository"
import { createContext } from "@open-base/core/lib/database/create-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 会社の暦で見直しの前日から、現決定を扱える担当者にだけ通知する。決定の中身と識別子を本文に含めない。 */
export async function runCreditLimitReviewNotice(
  input: Readonly<{
    env: Pick<
      Bindings,
      "DB" | "COMPANY_TIME_ZONE" | "ENABLED_OPT_IN_APPS" | "DISABLED_DEFAULT_APPS"
    >
    clock: () => Date
  }>,
) {
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: input.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: input.env.DISABLED_DEFAULT_APPS,
  })
  if (disabled.includes("credit-limit")) {
    return
  }
  const now = input.clock()
  const today = new ResolveCompanyBusinessDateService().resolve({
    timeZone: input.env.COMPANY_TIME_ZONE,
    now: now.toISOString(),
  })
  if (today instanceof Error) {
    throw today
  }
  const db = input.env.DB
  const context = createContext({ env: { DB: db, COMPANY_TIME_ZONE: input.env.COMPANY_TIME_ZONE } })
  const by = new Date(Date.parse(today + "T00:00:00Z") + 86400000).toISOString().slice(0, 10)
  const due = await new CreditLimitRepository(context).dueIds({ on: today, by })
  if (!due.length) {
    return
  }
  const permissions = new ListSystemPermissionHolderAccounts(context)
  const writers = await permissions.list({ permissionKey: "credit_limit:write", resource: null })
  const readers = await permissions.list({ permissionKey: "credit_limit:read", resource: null })
  if (writers instanceof Error) {
    throw writers
  }
  if (readers instanceof Error) {
    throw readers
  }
  const accounts = writers.filter((id) => readers.includes(id))
  const employees = await new CompanyEmployeeDirectory(context).findForAccountIds(accounts, today)
  if (employees instanceof Error) {
    throw employees
  }
  const recipients = employees
    .filter((row) => row.employee.employment?.status === "ACTIVE")
    .map((row) => row.accountId)
  if (!recipients.length) {
    return
  }
  const prepare = new PrepareSystemNotification(context)
  for (let start = 0; start < due.length; start += 50) {
    const statements = prepare.execute({
      notifications: due.slice(start, start + 50).map((id) => ({
        kind: "credit_limit:review",
        title: "見直しが必要な記録があります",
        body: "与信の限度額の一覧で、明日までに見直す決定を確認してください。",
        recipientAccountIds: recipients,
        publicationKey: "credit_limit:review:" + id,
        createdAt: now,
      })),
    })
    if (statements instanceof Error) {
      throw statements
    }
    await db.batch(statements.map((statement) => toD1Statement(db, statement)))
  }
}
