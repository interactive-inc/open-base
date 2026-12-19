import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type { SystemDatabase } from "@open-base/core/lib/database/execution-context"
import type { SystemRequestAudit } from "@open-base/core/system/identity/configuration/system-context"
import type { Context } from "hono"
import type { CompanyResourceWriteGuard } from "@/lib/company/ports/company-resource-write-guard"
import type { SystemMachineOperationActor } from "@open-base/core/system/authorization/interface/ports/machine-actor"

export type CompanyHttpEnvironment = {
  Bindings: { DB?: D1Database; COMPANY_TIME_ZONE?: string; NOW?: string }
  Variables: {
    companyActor?: CompanyActorValue
    accountTokenVersion?: number
    accountSessionFamilyId?: string | null
    accountMachineActor?: SystemMachineOperationActor | null
    companyClock?: () => Date
    companyResourceWriteGuard?: CompanyResourceWriteGuard
    database: SystemDatabase
    auditContext: SystemRequestAudit
  }
}

export type CompanyHttpContext = Context<CompanyHttpEnvironment>
