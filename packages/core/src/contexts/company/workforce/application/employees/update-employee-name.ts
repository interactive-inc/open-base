import type { OpenCompanyRevisionRepository } from "@open-base/core/company/revision/interface/operations/open-company-revision-repository"
import type { EmployeeProfileRepository } from "@open-base/core/company/workforce/infrastructure/repositories/employee/employee-profile.repository"
import type { EmployeeProfileVersion } from "@open-base/core/company/workforce/lib/employee-profile-version"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  EmployeeProfileChangeEntity,
  type EmployeeProfileUpdateInput,
} from "@open-base/core/company/workforce/domain/entities/employee-profile-change.entity"
import {
  CompanyForbiddenError,
  type CompanyOperationError,
} from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

type EmployeeProfileUpdateResult = Readonly<{
  employeeId: string
  employeeCode: string | null
  officialName: string
  phone: string | null
  profile: EmployeeProfileVersion
  replayed: boolean
}>

type Deps = Readonly<{
  employeeProfileRepository: EmployeeProfileRepository
  companyRevisionRepository: OpenCompanyRevisionRepository
}>

type Props = Readonly<{
  commandId: string
  profile: EmployeeProfileUpdateInput["profile"]
  reason: string
  code: string
  officialName: string
  actor: CompanyActorValue
  now: Date
}>

export class UpdateEmployeeName {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<EmployeeProfileUpdateResult | CompanyOperationError> {
    if (
      !props.actor.canAccessOrganization(COMPANY_DEFAULT_ORGANIZATION_ID) ||
      !props.actor.hasPermission("employee:write:basic")
    ) {
      return new CompanyForbiddenError()
    }

    const command = EmployeeProfileChangeEntity.create({
      commandId: props.commandId,
      profile: props.profile,
      reason: props.reason,
      actorAccountId: props.actor.accountId,
      recordedAt: props.now.getTime(),
      field: "officialName",
      value: props.officialName,
      employeeCode: props.code,
    })

    if (command instanceof Error) {
      return command
    }

    return this.deps.employeeProfileRepository.update(
      this.deps.companyRevisionRepository.append,
      command,
    )
  }
}
