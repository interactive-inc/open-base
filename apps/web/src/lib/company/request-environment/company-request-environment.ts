import type { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import type { RevisionPort } from "@open-base/core/lib/d1/revision-store"
import type { SystemDatabase } from "@open-base/core/lib/database/system-database"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type { SystemRequestAudit } from "@open-base/core/system/identity/interface/ports/system-context"
import type { Context } from "hono"
import type { CompanyResourceWriteGuard } from "@/lib/company/ports/company-resource-write-guard"
import type { SystemMachineOperationActor } from "@open-base/core/system/authorization/interface/queries/authorize-machine-operation"

export type CompanyHttpEnvironment = {
  Bindings: { DB?: D1Database; COMPANY_TIME_ZONE?: string; NOW?: string }
  Variables: {
    companyActor?: CompanyActorValue
    accountTokenVersion?: number
    accountSessionFamilyId?: string | null
    accountMachineActor?: SystemMachineOperationActor | null
    companyBusinessDate: ResolveCompanyBusinessDateService
    companyClock?: () => Date
    companyResourceWriteGuard?: CompanyResourceWriteGuard
    now: () => Date
    wallTime: () => number
    uuid: () => string
    revisions: RevisionPort
    database: SystemDatabase
    auditContext: SystemRequestAudit
  }
}

export type CompanyHttpContext = Context<CompanyHttpEnvironment>
