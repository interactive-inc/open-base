import type { EmployeeProfileRepository } from "@open-base/core/company/change/infrastructure/repositories/employee-profile.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { EmployeeProfileChangeEntity } from "@open-base/core/company/change/domain/entities/employee-profile-change.entity"
import { CompanyForbiddenError } from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

type Deps = Readonly<{
  employeeProfileRepository: EmployeeProfileRepository
}>

type Props = Readonly<{
  commandId: string
  profile: Readonly<{
    employeeId: string
    organizationRevision: number
    personRevision: number
    effectiveOn: string
  }>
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

  async execute(props: Props) {
    if (
      !props.actor.canAccessOrganization(CompanyOrganizationIdValue.DEFAULT) ||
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

    return this.deps.employeeProfileRepository.update(command)
  }
}
