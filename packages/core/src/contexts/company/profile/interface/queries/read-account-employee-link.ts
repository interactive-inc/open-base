import type { Context } from "@open-base/core/lib/database/execution-context"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { SystemAccountId } from "@open-base/core/company/kernel/domain/values/system-account-id.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { AccountEmployeeLink } from "@open-base/core/company/workforce/domain/values/account-employee-link.value"
import { ReadCompanyAccountEmployeeLinks } from "@open-base/core/company/profile/interface/queries/read-company-account-employee-links"

/** 対応を引く手がかり。AccountかEmployeeのどちらか一方と、基準日。 */
type LinkQuery =
  | Readonly<{ kind: "by_account"; accountId: SystemAccountId; asOf?: CalendarDate }>
  | Readonly<{ kind: "by_employee"; employeeId: EmployeeId; asOf?: CalendarDate }>

type ReadLinkResult =
  | Readonly<{ ok: true; records: ReadonlyArray<Readonly<{ link: AccountEmployeeLink }>> }>
  | Readonly<{ ok: false; cause: unknown }>

/** Company が所有する Account と Employee の対応だけを読み取る。 */
export class ReadAccountEmployeeLink {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async find(query: LinkQuery): Promise<ReadLinkResult> {
    const links = await new ReadCompanyAccountEmployeeLinks(this.c).findMany({
      asOf: query.asOf,
      ...(query.kind === "by_account"
        ? { accountIds: [query.accountId] }
        : { employeeIds: [query.employeeId] }),
    })

    if (links instanceof Error) {
      return { ok: false, cause: links }
    }

    return { ok: true, records: links.map((link) => ({ link })) }
  }
}
