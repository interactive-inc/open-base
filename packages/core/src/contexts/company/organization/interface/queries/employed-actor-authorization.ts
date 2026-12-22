import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CompanySessionValue } from "@open-base/core/company/workforce/domain/values/company-session.value"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/lib/authentication/system-read-authentication"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import { OpenCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { EmployedActorAuditAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/employed-actor-audit.adapter"
import { ForbiddenError, UnavailableError } from "@open-base/core/lib/errors"

type Props = Readonly<{
  session: CompanySessionValue | null
  authentication: SystemReadAuthentication | undefined
  permission: string
  requiredPermissions: readonly string[]
  requestId: string
}>

export class EmployedActorAuthorization {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const actor = props.session
    const authentication = props.authentication
    const permission = props.permission
    const requiredPermissions = props.requiredPermissions
    const now = this.c.var.now()

    if (
      !actor ||
      !authentication ||
      authentication.machineCredentialId !== null ||
      authentication.accountId !== actor.accountId
    ) {
      throw new ForbiddenError("human_session_required", "human_session_required")
    }

    const authorization = new AuthorizeSystemRead(this.c)

    const proof = await authorization.execute({
      authentication,
      at: now,
    })

    if (proof instanceof Error) {
      throw new UnavailableError("authorization_unavailable", "authorization_unavailable")
    }

    if (
      proof === null ||
      !proof.permissionKeys.has(permission) ||
      requiredPermissions.some((key) => !proof.permissionKeys.has(key))
    ) {
      throw new ForbiddenError("permission_required", "permission_required")
    }

    const snapshot = new CompanyAuthoritySnapshotGuard(this.c)

    const companyGuard = await snapshot.execute({
      accountIds: [actor.accountId],
      employeeCodes: [],
    })

    const employees = new OpenCompanyEmployeeDirectory(this.c)
    const people = await employees.findForAccountIds([actor.accountId])

    if (companyGuard instanceof Error || people instanceof Error) {
      throw new UnavailableError("employment_unavailable", "employment_unavailable")
    }

    const employee = people.find((person) => person.accountId === actor.accountId)?.employee

    if (employee?.id !== actor.employeeId || employee.employment?.status !== "ACTIVE") {
      throw new ForbiddenError("active_employment_required", "active_employment_required")
    }

    const assertions = proof.assertions(now)

    if (assertions instanceof Error) {
      throw new ForbiddenError("authorization_changed", "authorization_changed")
    }

    const guards = [...assertions, companyGuard]
    const auditAdapter = new EmployedActorAuditAdapter(this.c)

    const audit = auditAdapter.forRequest({
      accountId: actor.accountId,
      now,
      requestId: props.requestId,
      permission,
      guards,
    })

    return {
      db: this.c.env.DB,
      permissionKeys: proof.permissionKeys,
      guards,
      accountId: actor.accountId,
      employeeId: actor.employeeId,
      requestId: props.requestId,
      now,
      disclose: audit.disclose,
      audit: audit.audit,
    }
  }
}

export type EmployedActor = Awaited<ReturnType<EmployedActorAuthorization["execute"]>>
