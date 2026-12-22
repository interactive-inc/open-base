import type { OrganizationProfileChangeRepository } from "@open-base/core/company/organization/infrastructure/repositories/organization/organization-profile-change.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  OrganizationProfileChangeEntity,
  type OrganizationProfileChangeInput,
} from "@open-base/core/company/organization/domain/entities/organization-profile-change.entity"
import {
  CompanyForbiddenError,
  CompanyUnavailableError,
} from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"

type Deps = Readonly<{
  actor: CompanyActorValue
  organizationProfileChangeRepository: OrganizationProfileChangeRepository
  now: Date
  timeZone: string | undefined
}>

type Props = Readonly<{
  version: OrganizationProfileChangeInput["version"]
  reason: string
  commandId: string
  name: string
  representativeName: string
  locale: string
  timeZone: string
  fiscalYearStartMonth: number
}>

/** 確認した会社プロフィールを、表示した版と営業日で更新する。 */
export class UpdateOrganizationProfile {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    if (
      !this.deps.actor.canAccessOrganization(props.version.organizationId) ||
      !this.deps.actor.hasCapability("company:write")
    ) {
      return new CompanyForbiddenError()
    }

    if (!Number.isSafeInteger(this.deps.now.getTime())) {
      return new CompanyUnavailableError(
        "会社営業日を解決できません",
        "organization_profile_unavailable",
      )
    }

    const observedOn = new ResolveCompanyBusinessDateService().resolve({
      now: this.deps.now.toISOString(),
      timeZone: this.deps.timeZone,
    })

    if (observedOn instanceof Error) {
      return new CompanyUnavailableError(
        "会社営業日を解決できません",
        "organization_profile_unavailable",
        { cause: observedOn },
      )
    }

    const command = OrganizationProfileChangeEntity.create({
      ...props,
      actorAccountId: this.deps.actor.accountId,
      observedOn,
      recordedAt: this.deps.now.getTime(),
    })

    if (command instanceof Error) {
      return command
    }

    return this.deps.organizationProfileChangeRepository.change(command)
  }
}
