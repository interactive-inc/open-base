import type { OrganizationProfileChangeRepository } from "@open-base/core/company/organization/infrastructure/repositories/organization-profile-change.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { OrganizationProfileChangeEntity } from "@open-base/core/company/organization/domain/entities/organization-profile-change.entity"
import type { OrganizationProfileVersionValue } from "@open-base/core/company/organization/domain/values/organization-profile-version.value"
import {
  CompanyForbiddenError,
  CompanyUnavailableError,
} from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"

type Deps = Readonly<{
  organizationProfileChangeRepository: OrganizationProfileChangeRepository
}>

type Props = Readonly<{
  version: OrganizationProfileVersionValue
  reason: string
  commandId: string
  name: string
  representativeName: string
  locale: string
  timeZone: string
  fiscalYearStartMonth: number
  address?:
    | {
        country: string | null
        postalCode: string | null
        region: string | null
        city: string | null
        lines: string[]
      }
    | null
    | undefined
  phone?: string | null | undefined
  actor: CompanyActorValue
  now: Date
  businessTimeZone: string | undefined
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
      !props.actor.canAccessOrganization(props.version.organizationId) ||
      !props.actor.hasCapability("company:write")
    ) {
      return new CompanyForbiddenError()
    }

    if (!Number.isSafeInteger(props.now.getTime())) {
      return new CompanyUnavailableError(
        "会社営業日を解決できません",
        "organization_profile_unavailable",
      )
    }

    const observedOn = new ResolveCompanyBusinessDateService().resolve({
      now: props.now.toISOString(),
      timeZone: props.businessTimeZone,
    })

    if (observedOn instanceof Error) {
      return new CompanyUnavailableError(
        "会社営業日を解決できません",
        "organization_profile_unavailable",
        { cause: observedOn },
      )
    }

    const command = OrganizationProfileChangeEntity.create({
      ...omitKeys(props, ["actor", "now", "businessTimeZone"]),
      actorAccountId: props.actor.accountId,
      observedOn,
      recordedAt: props.now.getTime(),
    })

    if (command instanceof Error) {
      return command
    }

    return this.deps.organizationProfileChangeRepository.change(command)
  }
}
