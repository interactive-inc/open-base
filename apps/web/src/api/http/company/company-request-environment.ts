import type { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"
import type { RevisionPort } from "@open-base/core/lib/d1/revision-port"
import type { SystemDatabase } from "@open-base/core/lib/database/system-database"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type { SystemRequestAudit } from "@open-base/core/system/identity/domain/values/system-request-audit.value"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/domain/values/system-read-authentication.value"

export type CompanyHttpEnvironment = {
  Bindings: { DB?: D1Database; COMPANY_TIME_ZONE?: string; NOW?: string }
  Variables: {
    companyActor?: CompanyActorValue
    bearerReadAuthentication?: SystemReadAuthentication
    companyBusinessDate: ResolveCompanyBusinessDateService
    companyClock?: () => Date
    now: () => Date
    wallTime: () => number
    uuid: () => string
    revisions: RevisionPort
    requireCompanyAccess: (
      authorization?: Readonly<Record<string, unknown>>,
    ) => Promise<RevisionAccess>
    database: SystemDatabase
    auditContext: SystemRequestAudit
  }
}
