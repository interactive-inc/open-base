import {
  EmployeeProfileChangeEntity,
  type EmployeeProfileUpdateInput,
} from "@open-base/core/company/workforce/domain/entities/employee-profile-change.entity"
import {
  CompanyForbiddenError,
  type CompanyOperationError,
} from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type {
  EmployeeProfileRepository,
  EmployeeProfileUpdateResult,
} from "@open-base/core/company/workforce/infrastructure/repositories/employee/employee-profile.repository"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/domain/definitions/company-organization-identity.definition"

type Context = Readonly<{
  actor: CompanyActorValue
  repository: EmployeeProfileRepository
  now: Date
}>

export class UpdateEmployeePhone {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(
    input: EmployeeProfileUpdateInput & Readonly<{ phone: string | null }>,
  ): Promise<EmployeeProfileUpdateResult | CompanyOperationError> {
    if (
      !this.c.actor.canAccessOrganization(COMPANY_DEFAULT_ORGANIZATION_ID) ||
      this.c.actor.employeeId !== input.profile.employeeId
    )
      return new CompanyForbiddenError()
    const command = EmployeeProfileChangeEntity.create({
      commandId: input.commandId,
      profile: input.profile,
      reason: input.reason,
      actorAccountId: this.c.actor.accountId,
      recordedAt: this.c.now.getTime(),
      field: "phone",
      value: input.phone,
      employeeCode: null,
    })
    if (command instanceof Error) return command
    return this.c.repository.update(command)
  }
}
