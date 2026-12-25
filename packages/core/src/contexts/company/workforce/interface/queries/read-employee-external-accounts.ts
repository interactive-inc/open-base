import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { CompanyUnavailableError } from "@open-base/core/company/kernel/domain/errors"
import { ReadCompanyDay } from "@open-base/core/company/revision/interface/queries/read-company-day"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"

type Props = Readonly<{ employeeId: EmployeeId }>

type EmployeeExternalAccount = Readonly<{
  id: string
  provider: string
  subject: string
  workspace: string | null
  handle: string | null
  display_name: string | null
  url: string | null
}>

/** 一人の従業員が今日持つ、外部のサービスのアカウント。 */
export class ReadEmployeeExternalAccounts {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<ReadonlyArray<EmployeeExternalAccount> | CompanyUnavailableError> {
    return new ReadCompanyDay(this.c).execute<EmployeeExternalAccount>({
      employees: sql`SELECT ${props.employeeId} AS id`,
      selection: sql`SELECT id, provider, subject, workspace, handle, display_name, url
        FROM day_external_accounts ORDER BY provider, subject, id`,
    })
  }
}
