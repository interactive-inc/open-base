import { HTTPException } from "hono/http-exception"
import type { CompanyContext } from "@open-base/core/company/workforce/configuration/company-context"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/definitions/calendar-date.definition"
import { openCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { openCompanyAccountEmployeeLinksRead } from "@open-base/core/company/profile/interface/operations/open-company-account-employee-links-read"
import type { AnnouncementAudience } from "@open-base/core/knowledge/announcement/domain/announcement-command"
import {
  selectAnnouncementRecipients,
  type AnnouncementCandidate,
} from "@open-base/core/knowledge/announcement/domain/policies/select-announcement-recipients.policy"

const PAGE = 100
/** 対象者を選ぶために読む在籍者の上限。これを超える会社では、件数の多い告知を拒否する。 */
const MAX_CANDIDATES = 5000

/**
 * 告知の対象を、掲載する日の在籍と主務の組織で対象者に解決する。従業員の名簿とアカウントの対応は Company の
 * 公開操作で読む。読んだ後に Company が変われば、主体の準備で作った検査が保存のバッチを取り消す。
 */
export function prepareAnnouncementAudience(
  c: Readonly<{ env: CompanyContext["env"] }>,
  today: CalendarDate,
) {
  return async (audience: AnnouncementAudience) => {
    const directory = openCompanyEmployeeDirectory({ env: c.env, asOf: today })
    const candidates: AnnouncementCandidate[] = []
    for (let offset = 0; ; offset += PAGE) {
      const page = await directory.list({
        query: null,
        organizationUnit: null,
        status: "active",
        limit: PAGE,
        offset,
      })
      if (page instanceof Error)
        throw new HTTPException(503, { message: "employee_directory_unavailable" })
      if (page.total > MAX_CANDIDATES) return "announcement_audience_too_large" as const
      for (const employee of page.employees)
        if (employee.employment?.status === "ACTIVE")
          candidates.push({
            employeeId: employee.id,
            organizationUnitId: employee.primaryAssignment?.organizationUnitId ?? null,
          })
      if (offset + PAGE >= page.total) break
    }
    const selected = selectAnnouncementRecipients(audience, candidates)
    if (typeof selected === "string") return selected
    const links = await openCompanyAccountEmployeeLinksRead({ env: c.env }).findMany({
      employeeIds: selected,
      asOf: today,
    })
    if (links instanceof Error)
      throw new HTTPException(503, { message: "employee_directory_unavailable" })
    const accounts = new Map<string, string>(links.map((link) => [link.employeeId, link.accountId]))
    return selected.map((employeeId) => ({
      employee_id: employeeId,
      account_id: accounts.get(employeeId) ?? null,
    }))
  }
}
