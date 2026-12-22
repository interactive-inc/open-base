import type { EmployeeResourceAdoptionRepository } from "@open-base/core/company/workforce/infrastructure/repositories/employee-resource-adoption/employee-resource-adoption.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  EmployeeResourceAdoptionEntity,
  type EmployeeResourceAdoptionInput,
} from "@open-base/core/company/workforce/domain/entities/employee-resource-adoption.entity"
import { CompanyForbiddenError } from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

type Deps = Readonly<{
  actor: CompanyActorValue
  employeeResourceAdoptionRepository: EmployeeResourceAdoptionRepository
  now: Date
}>

type Props = Readonly<{
  commandId: string
  employeeId: string
  expectedRevision: number
  snapshotDigest: string
  observedOn: EmployeeResourceAdoptionInput["observedOn"]
  reason: string
  resources: EmployeeResourceAdoptionInput["resources"]
  reuseExistingHistory?: true
}>

/** 確認した従業員の人物・雇用履歴を会社の公開正本へ接続する。 */
export class ApplyEmployeeResourceAdoption {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    if (
      !this.deps.actor.canAccessOrganization(COMPANY_DEFAULT_ORGANIZATION_ID) ||
      !this.deps.actor.hasCapability("company:admin")
    ) {
      return new CompanyForbiddenError()
    }

    const command = EmployeeResourceAdoptionEntity.create({
      ...props,
      actorAccountId: this.deps.actor.accountId,
      recordedAt: this.deps.now.getTime(),
    })

    if (command instanceof Error) {
      return command
    }

    return this.deps.employeeResourceAdoptionRepository.adopt(command)
  }
}
