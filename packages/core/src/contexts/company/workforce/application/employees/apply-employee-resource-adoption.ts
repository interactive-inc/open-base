import type { EmployeeResourceAdoptionRepository } from "@open-base/core/company/workforce/infrastructure/repositories/employee-resource-adoption/employee-resource-adoption.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  EmployeeResourceAdoptionEntity,
  type EmployeeResourceAdoptionInput,
} from "@open-base/core/company/workforce/domain/entities/employee-resource-adoption.entity"
import { CompanyForbiddenError } from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

type Deps = Readonly<{
  employeeResourceAdoptionRepository: EmployeeResourceAdoptionRepository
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
  actor: CompanyActorValue
  now: Date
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
      !props.actor.canAccessOrganization(COMPANY_DEFAULT_ORGANIZATION_ID) ||
      !props.actor.hasCapability("company:admin")
    ) {
      return new CompanyForbiddenError()
    }

    const command = EmployeeResourceAdoptionEntity.create({
      ...omitKeys(props, ["actor", "now"]),
      actorAccountId: props.actor.accountId,
      recordedAt: props.now.getTime(),
    })

    if (command instanceof Error) {
      return command
    }

    return this.deps.employeeResourceAdoptionRepository.adopt(command)
  }
}
