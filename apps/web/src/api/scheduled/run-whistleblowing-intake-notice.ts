import { createContext } from "@open-base/core/lib/database/create-context"
import type { Bindings } from "@/bindings"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { PrepareSystemNotification } from "@open-base/core/system/notification/interface/operations/prepare-system-notification"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { ReadCompanyAccountEmployeeLinks } from "@open-base/core/company/profile/interface/queries/read-company-account-employee-links"
import { WhistleblowingDesignationReadAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-designation-read.adapter"
import { WhistleblowingIntakeNoticeAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-intake-notice.adapter"

/** さかのぼって知らせる日数。定期起動が止まっていた日の受付も拾う。 */
const LOOKBACK_DAYS = 7

/** 知らせの文面。通報の種類、中身、識別子、日を載せない。 */
const WHISTLEBLOWING_INTAKE_NOTICE = {
  kind: "whistleblowing:intake_received",
  title: "新しい受付があります",
  body: "担当する窓口に、新しい通報か通報者からの情報の追加があります。通報の一覧で確かめてください。",
} as const

function addDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) + days * 86400000).toISOString().slice(0, 10)
}

/**
 * 今の担当者に、新しい受付があることをSystemの通知で知らせる定期の処理。受け付けや情報の追加の要求の中では知らせず、
 * 会社の今日より前の日の受付だけを、定期起動の時刻に知らせる。通知の時刻から受け付けた時刻が分からないようにするため。
 *
 * - 担当者ごとに、受け持つ種類の通報のうち外されていない通報に、通報者の受け付けか情報の追加があった日だけを数える。
 * - 知らせは日と担当者ごとに一度だけで（`publicationKey`）、何度起動しても増えない。件数、種類、中身、通報の識別子を
 *   載せず、通知の出どころ（`source`）も持たない。
 * - Systemの通知は送り手を求めないので、主体を作らない。通報者を指す値は扱わない。
 * - 担当者ごとに別のバッチで送り、一人の失敗でほかの担当者への知らせを止めない。失敗は次の起動で再試行する。
 */
export async function runScheduledWhistleblowingIntakeNotice(
  input: Readonly<{
    env: Pick<
      Bindings,
      "DB" | "COMPANY_TIME_ZONE" | "ENABLED_OPT_IN_APPS" | "DISABLED_DEFAULT_APPS"
    >
    clock: () => Date
  }>,
): Promise<ReadonlyArray<string> | Error> {
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: input.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: input.env.DISABLED_DEFAULT_APPS,
  })
  if (disabled.includes("whistleblowing")) {
    return []
  }
  const now = input.clock()
  const today = new ResolveCompanyBusinessDateService().resolve({
    timeZone: input.env.COMPANY_TIME_ZONE,
    now: now.toISOString(),
  })
  if (today instanceof Error) {
    return today
  }
  const db = input.env.DB
  const context = createContext(db)
  const handlers = new WhistleblowingDesignationReadAdapter(context)
  const designations = await handlers.effective()
  if (designations.length === 0) {
    return []
  }
  const env = { DB: db, COMPANY_TIME_ZONE: input.env.COMPANY_TIME_ZONE }
  const employees = await new CompanyEmployeeDirectory({
    env,
    var: context.var,
  }).findForEmployeeIds(
    designations.map((designation) => WorkforceIdValue.restore("employee", designation.employeeId)),
    today,
  )
  if (employees instanceof Error) {
    return employees
  }
  const active = new Set(
    employees
      .filter((entry) => entry.employment?.status === "ACTIVE")
      .map((entry) => String(entry.id)),
  )
  const links = await new ReadCompanyAccountEmployeeLinks(context).findMany({
    employeeIds: [...active],
    asOf: today,
  })
  if (links instanceof Error) {
    return links
  }
  const accounts = new Map(links.map((link) => [String(link.employeeId), String(link.accountId)]))
  const intake = new WhistleblowingIntakeNoticeAdapter(context)
  const notification = new PrepareSystemNotification(context)
  const published: string[] = []
  let failure: Error | null = null
  for (const designation of designations) {
    const accountId = accounts.get(designation.employeeId)
    if (!active.has(designation.employeeId) || accountId === undefined) {
      continue
    }
    const dates = await intake.datesFor({
      employeeId: designation.employeeId,
      kinds: designation.kinds,
      from: addDays(today, -LOOKBACK_DAYS),
      before: today,
    })
    if (dates.length === 0) {
      continue
    }
    try {
      await db.batch([
        handlers.requireEffective([designation.id]),
        intake.requireDates(designation.employeeId, designation.kinds, dates),
        ...dates.flatMap((date) => {
          const statements = notification.execute({
            ...WHISTLEBLOWING_INTAKE_NOTICE,
            recipientAccountIds: [accountId],
            publicationKey: `whistleblowing:intake:${date}:${accountId}`,
            createdAt: now,
          })
          if (statements instanceof Error) {
            throw statements
          }
          return statements.map((statement) => toD1Statement(db, statement))
        }),
      ])
      published.push(accountId)
    } catch (error) {
      failure = error instanceof Error ? error : new Error("whistleblowing notice failed")
    }
  }
  return failure ?? published
}
