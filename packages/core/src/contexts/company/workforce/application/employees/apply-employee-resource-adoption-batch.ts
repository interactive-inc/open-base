import type { EmployeeResourceAdoptionBatchRepository } from "@open-base/core/company/workforce/infrastructure/repositories/employee-resource-adoption/employee-resource-adoption-batch.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  EmployeeResourceAdoptionBatchEntity,
  type EmployeeResourceAdoptionBatchInput,
} from "@open-base/core/company/workforce/domain/entities/employee-resource-adoption-batch.entity"
import { CompanyForbiddenError } from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

type Deps = Readonly<{
  employeeResourceAdoptionBatchRepository: EmployeeResourceAdoptionBatchRepository
}>

type Props = Readonly<{
  commandId: string
  expectedRevision: number
  observedOn: EmployeeResourceAdoptionBatchInput["observedOn"]
  reason: string
  employees: EmployeeResourceAdoptionBatchInput["employees"]
  actor: CompanyActorValue
  now: Date
}>

/** 確認した全従業員の既存公開履歴を一括で接続する。 */
export class ApplyEmployeeResourceAdoptionBatch {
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

    const command = EmployeeResourceAdoptionBatchEntity.create({
      ...omitKeys(props, ["actor", "now"]),
      actorAccountId: props.actor.accountId,
      recordedAt: props.now.getTime(),
    })

    if (command instanceof Error) {
      return command
    }

    return this.deps.employeeResourceAdoptionBatchRepository.adopt(command)
  }
}
