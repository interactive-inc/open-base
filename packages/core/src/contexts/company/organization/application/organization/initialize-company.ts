import type { CompanyBootstrapRepository } from "@open-base/core/company/organization/infrastructure/repositories/organization/company-bootstrap.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  CompanyBootstrapEntity,
  type CompanyBootstrapInput,
} from "@open-base/core/company/organization/domain/entities/company-bootstrap.entity"
import {
  CompanyForbiddenError,
  CompanyUnavailableError,
} from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

type Deps = Readonly<{
  actor: CompanyActorValue
  companyBootstrapRepository: CompanyBootstrapRepository
  commitAssertions?: Parameters<CompanyBootstrapRepository["initialize"]>[1]
  now: Date
  timeZone: string | undefined
}>

type Props = Readonly<{
  employmentType: CompanyBootstrapInput["employmentType"]
  employeeCode: string
  employeeName: string
  effectiveOn: string
  reason: string
  commandId: string
  representativeName: string
  locale: string
  timeZone: string
  fiscalYearStartMonth: number
  organizationName: string
  initialResponsibilities: CompanyBootstrapInput["initialResponsibilities"]
}>

/** 明示した会社情報と最初の従業員で、空のCompanyを初期化する。 */
export class InitializeCompany {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    if (
      !this.deps.actor.hasCapability("company:admin") ||
      !this.deps.actor.canAccessOrganization(COMPANY_DEFAULT_ORGANIZATION_ID)
    ) {
      return new CompanyForbiddenError()
    }

    const observedOn = new ResolveCompanyBusinessDateService().resolve({
      now: this.deps.now.toISOString(),
      timeZone: this.deps.timeZone,
    })

    if (observedOn instanceof Error) {
      return new CompanyUnavailableError(
        "会社営業日を解決できません",
        "company_bootstrap_unavailable",
        { cause: observedOn },
      )
    }

    const command = CompanyBootstrapEntity.create({
      ...props,
      accountId: this.deps.actor.accountId,
      observedOn,
      recordedAt: this.deps.now.getTime(),
    })

    if (command instanceof Error) {
      return command
    }

    return this.deps.companyBootstrapRepository.initialize(command, this.deps.commitAssertions)
  }
}
