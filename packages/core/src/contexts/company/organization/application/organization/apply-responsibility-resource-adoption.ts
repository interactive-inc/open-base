import {
  ResponsibilityResourceAdoptionEntity,
  type ResponsibilityResourceAdoptionInput,
} from "@open-base/core/company/organization/domain/entities/responsibility-resource-adoption.entity"
import { CompanyForbiddenError } from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type { ResponsibilityResourceAdoptionRepository } from "@open-base/core/company/organization/infrastructure/repositories/organization/responsibility-resource-adoption.repository"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/domain/definitions/company-organization-identity.definition"

type Context = Readonly<{
  actor: CompanyActorValue
  repository: ResponsibilityResourceAdoptionRepository
  now: Date
}>

/** 確認した責務の全期間履歴を公開正本へ接続する。 */
export class ApplyResponsibilityResourceAdoption {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(input: ResponsibilityResourceAdoptionInput) {
    if (
      !this.c.actor.canAccessOrganization(COMPANY_DEFAULT_ORGANIZATION_ID) ||
      !this.c.actor.hasCapability("company:admin")
    )
      return new CompanyForbiddenError()
    const command = ResponsibilityResourceAdoptionEntity.create({
      ...input,
      actorAccountId: this.c.actor.accountId,
      recordedAt: this.c.now.getTime(),
    })
    if (command instanceof Error) return command
    return this.c.repository.adopt(command)
  }
}
