import { companyId } from "@open-base/core/company/kernel/lib/company-id"
import type { ResourceRevisionInput } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { EmploymentType } from "@open-base/core/company/employment/lib/employment-type"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

/** 新しい従業員と最初の雇用の宣言。 */
type InitialWorkforceDeclaration = Readonly<{
  employeeId: string
  employmentId: string
  officialName: string
  employeeCode: string | null
  email: string | null
  phone: string | null
  employmentType: EmploymentType
  status: "active" | "leave"
  effectiveOn: CalendarDate
  accountLink?: Readonly<{ accountId: string; effectiveOn: CalendarDate }>
}>

export class InitialWorkforceResourcesService {
  /** 新規登録の宣言から、公開する人、従業員、雇用、Accountとの対応を組み立てる。 */
  initialWorkforceResources(
    input: InitialWorkforceDeclaration,
  ): ReadonlyArray<ResourceRevisionInput> {
    const organizationId = COMPANY_DEFAULT_ORGANIZATION_ID
    const personId = companyId.generateCompanyId("person", input.employeeId)

    const base = {
      organizationId,
      revision: 1,
      effectiveFrom: input.effectiveOn,
      effectiveTo: null,
    }

    const status = input.status === "active" ? "ACTIVE" : "ON_LEAVE"

    return [
      {
        ...base,
        type: "person",
        id: personId,
        state: "active",
        attributes: {
          officialName: input.officialName,
          email: input.email,
          phone: input.phone,
        },
      },
      {
        ...base,
        type: "employee",
        id: input.employeeId,
        state: "active",
        attributes: {
          personId,
          employeeCode: input.employeeCode,
        },
      },
      {
        ...base,
        type: "employment",
        id: input.employmentId,
        state: "active",
        attributes: {
          employeeId: input.employeeId,
          employmentType: input.employmentType,
          status,
        },
      },
      ...(input.accountLink === undefined
        ? []
        : [
            {
              ...base,
              type: "account-employee-link",
              id: companyId.generateCompanyId("account-link", input.employeeId),
              state: "active",
              effectiveFrom: input.accountLink.effectiveOn,
              attributes: {
                accountId: input.accountLink.accountId,
                employeeId: input.employeeId,
              },
            } satisfies ResourceRevisionInput,
          ]),
    ]
  }
}
