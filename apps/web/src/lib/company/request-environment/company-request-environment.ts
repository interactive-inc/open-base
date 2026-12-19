import type { CompanyActorValue } from "@/contexts/company/workforce/domain/values/company-actor.value"
import type { SystemDatabase } from "@/lib/database/execution-context"
import type { SystemRequestAudit } from "@/contexts/system/identity/configuration/system-context"
import type { Context } from "hono"
import type { CompanyResourceWriteGuard } from "@/lib/company/ports/company-resource-write-guard"
import type { SystemMachineOperationActor } from "@/contexts/system/authorization/interface/ports/machine-actor"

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
