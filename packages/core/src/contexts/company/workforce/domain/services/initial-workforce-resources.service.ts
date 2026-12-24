import type { EmploymentTypeValue } from "@open-base/core/company/kernel/domain/values/employment-type.value"
import { CompanyIdValue } from "@open-base/core/company/kernel/domain/values/company-id.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

/** 新しい従業員と最初の雇用の宣言。 */
type InitialWorkforceDeclaration = Readonly<{
  employeeId: string
  employmentId: string
  officialName: string
  employeeCode: string | null
  email: string | null
  phone: string | null
  employmentType: EmploymentTypeValue["type"]
  status: "active" | "leave"
  effectiveOn: CalendarDate
  accountLink?: Readonly<{ accountId: string; effectiveOn: CalendarDate }>
}>

export class InitialWorkforceResourcesService {
  /** 新規登録の宣言から、公開する人、従業員、雇用、Accountとの対応を組み立てる。 */
  initialWorkforceResources(
    input: InitialWorkforceDeclaration,
  ): ReadonlyArray<CompanyResourceDraft> {
    const organizationId = CompanyOrganizationIdValue.DEFAULT
    const personId = CompanyIdValue.derive("person", input.employeeId)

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
              id: CompanyIdValue.derive("account-link", input.employeeId),
              state: "active",
              effectiveFrom: input.accountLink.effectiveOn,
              attributes: {
                accountId: input.accountLink.accountId,
                employeeId: input.employeeId,
              },
            } satisfies CompanyResourceDraft,
          ]),
    ]
  }
}
