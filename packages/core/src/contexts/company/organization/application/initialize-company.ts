import type { EmploymentTypeValue } from "@open-base/core/company/kernel/domain/values/employment-type.value"
import type { CompanyBootstrapRepository } from "@open-base/core/company/organization/infrastructure/repositories/company-bootstrap.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyBootstrapEntity } from "@open-base/core/company/organization/domain/entities/company-bootstrap.entity"
import {
  CompanyForbiddenError,
  CompanyUnavailableError,
} from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

type Deps = Readonly<{
  companyBootstrapRepository: CompanyBootstrapRepository
}>

type Props = Readonly<{
  employmentType: EmploymentTypeValue["type"]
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
  initialResponsibilities: ReadonlyArray<"MANAGER" | "PEOPLE_OPERATIONS">
  actor: CompanyActorValue
  now: Date
  businessTimeZone: string | undefined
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
      !props.actor.hasCapability("company:admin") ||
      !props.actor.canAccessOrganization(CompanyOrganizationIdValue.DEFAULT)
    ) {
      return new CompanyForbiddenError()
    }

    const observedOn = new ResolveCompanyBusinessDateService().resolve({
      now: props.now.toISOString(),
      timeZone: props.businessTimeZone,
    })

    if (observedOn instanceof Error) {
      return new CompanyUnavailableError(
        "会社営業日を解決できません",
        "company_bootstrap_unavailable",
        { cause: observedOn },
      )
    }

    const command = CompanyBootstrapEntity.create({
      ...omitKeys(props, ["actor", "now", "businessTimeZone"]),
      accountId: props.actor.accountId,
      observedOn,
      recordedAt: props.now.getTime(),
    })

    if (command instanceof Error) {
      return command
    }

    return this.deps.companyBootstrapRepository.initialize(command)
  }
}
