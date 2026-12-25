import type { CompanyEmployeeDirectoryEntry } from "@open-base/core/company/workforce/domain/values/employee-directory-entry.value"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"

type Props = Readonly<{
  accountIds: ReadonlyArray<string>
  at: Date
}>

/**
 * 手続きに関わる人を、アカウントから引く。返すのは、その日に在籍しているか休職している従業員だけで、退職した人と、
 * 従業員につながらないアカウントは入らない。
 */
export class ReadProcedureParticipantsAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<ReadonlyMap<string, CompanyEmployeeDirectoryEntry> | Error> {
    const entries = await new CompanyEmployeeDirectory({
      env: this.c.env,
      var: { ...this.c.var, now: () => props.at },
    }).findForAccountIds(
      [...new Set(props.accountIds)].map((value) => new AccountIdValue({ value }).value),
    )

    return entries instanceof Error
      ? entries
      : new Map(
          entries
            .filter((entry) =>
              ["ACTIVE", "ON_LEAVE"].includes(entry.employee.employment?.status ?? ""),
            )
            .map((entry) => [entry.accountId, entry.employee]),
        )
  }
}
