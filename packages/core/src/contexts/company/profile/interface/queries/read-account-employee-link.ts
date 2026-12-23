import type { Context } from "@open-base/core/lib/database/execution-context"
import type {
  AccountEmployeeLinkQuery,
  AccountEmployeeLinkReadPort,
  AccountEmployeeLinkReadPortResult,
} from "@open-base/core/company/profile/interface/queries/resolve-account-employee-link"
import { ReadCompanyAccountEmployeeLinks } from "@open-base/core/company/profile/interface/queries/read-company-account-employee-links"

/** Company が所有する Account と Employee の対応だけを読み取る。 */
export class ReadAccountEmployeeLink implements AccountEmployeeLinkReadPort {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async find(query: AccountEmployeeLinkQuery): Promise<AccountEmployeeLinkReadPortResult> {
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
