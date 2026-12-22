import type { ResponsibilityResourceAdoptionRepository } from "@open-base/core/company/organization/infrastructure/repositories/organization/responsibility-resource-adoption.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  ResponsibilityResourceAdoptionEntity,
  type ResponsibilityResourceAdoptionInput,
} from "@open-base/core/company/organization/domain/entities/responsibility-resource-adoption.entity"
import { CompanyForbiddenError } from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

type Deps = Readonly<{
  actor: CompanyActorValue
  responsibilityResourceAdoptionRepository: ResponsibilityResourceAdoptionRepository
  now: Date
}>

type Props = Readonly<{
  employeeId: string
  reason: string
  commandId: string
  expectedRevision: number
  observedOn: string
  snapshotDigest: string
  mappings: ResponsibilityResourceAdoptionInput["mappings"]
}>

/** 確認した責務の全期間履歴を公開正本へ接続する。 */
export class ApplyResponsibilityResourceAdoption {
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

    const command = ResponsibilityResourceAdoptionEntity.create({
      ...props,
      actorAccountId: this.deps.actor.accountId,
      recordedAt: this.deps.now.getTime(),
    })

    if (command instanceof Error) {
      return command
    }

    return this.deps.responsibilityResourceAdoptionRepository.adopt(command)
  }
}
