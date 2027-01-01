import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { ReadCompanyAccountEmployeeLinks } from "@open-base/core/company/profile/interface/queries/read-company-account-employee-links"
import { SelectAnnouncementRecipientsService } from "@open-base/core/knowledge/announcement/domain/services/select-announcement-recipients.service"

const selectAnnouncementRecipientsService = new SelectAnnouncementRecipientsService()

const PAGE = 100
/** 対象者を選ぶために読む在籍者の上限。これを超える会社では、件数の多い告知を拒否する。 */
const MAX_CANDIDATES = 5000

/** 告知の対象の指定。 */
type Audience =
  | Readonly<{ type: "all" }>
  | Readonly<{
      type: "organization_units"
      organization_unit_ids: readonly string[]
      position_titles?: readonly string[] | undefined
    }>
  | Readonly<{ type: "employees"; employee_ids: readonly string[] }>

/**
 * 告知の対象を、掲載する日の在籍と主務の組織で対象者に解決する。従業員の名簿とアカウントの対応は Company の
 * 公開操作で読む。読んだ後に Company が変われば、主体の準備で作った検査が保存のバッチを取り消す。
 */
export class AnnouncementAudienceAdapter {
  constructor(private readonly c: Context) {}
  async resolve(audience: Audience, date: string) {
    const today = CalendarDateValue.restore(date)
    const directory = new CompanyEmployeeDirectory(this.c)

    const candidates: {
      employeeId: string
      organizationUnitId: string | null
      positionTitle: string | null
    }[] = []

    for (let offset = 0; ; offset += PAGE) {
      const page = await directory.list(
        {
          query: null,
          organizationUnit: null,
          status: "active",
          limit: PAGE,
          offset,
        },
        today,
      )

      if (page instanceof Error) {
        return new UnavailableError("employee_directory_unavailable", undefined, { cause: page })
      }

      if (page.total > MAX_CANDIDATES) {
        return new ConflictError("announcement_audience_too_large")
      }

      for (const employee of page.employees) {
        if (employee.employment?.status === "ACTIVE") {
          candidates.push({
            employeeId: employee.id,
            positionTitle: employee.primaryAssignment?.positionTitle ?? null,
            organizationUnitId: employee.primaryAssignment?.organizationUnitId ?? null,
          })
        }
      }

      if (offset + PAGE >= page.total) {
        break
      }
    }

    const selected = selectAnnouncementRecipientsService.selectAnnouncementRecipients(
      audience,
      candidates,
    )

    if (selected instanceof ApplicationError) {
      return selected
    }

    const accountLinks = new ReadCompanyAccountEmployeeLinks(this.c)

    const links = await accountLinks.findMany({
      employeeIds: selected,
      asOf: today,
    })

    if (links instanceof Error) {
      return new UnavailableError("employee_directory_unavailable", undefined, { cause: links })
    }

    const accounts = new Map<string, string>(links.map((link) => [link.employeeId, link.accountId]))

    return selected.map((employeeId) => ({
      employee_id: employeeId,
      account_id: accounts.get(employeeId) ?? null,
    }))
  }
}
