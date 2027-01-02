import type { Context } from "@open-base/core/lib/database/execution-context"
import type { EmployeeRecoveryEntity } from "@open-base/core/company/personnel/domain/entities/employee-recovery.entity"
import { employeeRecoveryRevisions as table } from "@open-base/core/database/schema/company/personnel/employee-recovery"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { sql } from "drizzle-orm"

const storage = { table, target: "employee_recovery" }
export class EmployeeRecoveryRepository {
  constructor(private readonly c: Context) {}
  load(id: string, key: string) {
    return this.c.var.revisions.load(table, { id, key, compare: "latest" })
  }
  list(id: string, before: number | undefined, limit: number) {
    return this.c.var.revisions.read<EmployeeRecoveryEntity["version"]>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: before ? sql`current.revision<${before}` : undefined,
      },
      { id, offset: 0, limit, history: true },
    )
  }
  save(record: EmployeeRecoveryEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: record.version,
      key,
      references: [
        batchGuard(
          this.c.env.DB,
          sql`(SELECT revision FROM company_organizations WHERE id=${CompanyOrganizationIdValue.DEFAULT})=${record.companyRevision}`,
        ),
      ],
    })
  }
}
