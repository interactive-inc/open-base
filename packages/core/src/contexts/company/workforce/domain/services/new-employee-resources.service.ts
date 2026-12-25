import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { CompanyIdValue } from "@open-base/core/company/kernel/domain/values/company-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

type Props = Readonly<{
  employeeId: string
  officialName: string
  employeeCode: string | null
  email: string | null
  startsOn: CalendarDate
  /** 従業員が使うAccount。まだ無ければ対応を作らない。 */
  account: Readonly<{ id: string; startsOn: CalendarDate }> | null
}>

/** 新しい従業員の、人、従業員、Accountとの対応の最初の版を組み立てる。雇用は、始め方を知る呼び出し側が作る。 */
export class NewEmployeeResourcesService {
  create(props: Props): ReadonlyArray<CompanyResourceDraft> {
    const personId = CompanyIdValue.derive("person", props.employeeId)

    const base = {
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      revision: 1,
      state: "active" as const,
      effectiveFrom: props.startsOn,
      effectiveTo: null,
    }

    const person: CompanyResourceDraft = {
      ...base,
      type: "person",
      id: personId,
      attributes: { officialName: props.officialName, email: props.email, phone: null },
    }

    const employee: CompanyResourceDraft = {
      ...base,
      type: "employee",
      id: props.employeeId,
      attributes: { personId, employeeCode: props.employeeCode },
    }

    if (props.account === null) {
      return [person, employee]
    }

    return [
      person,
      employee,
      {
        ...base,
        type: "account-employee-link",
        id: CompanyIdValue.derive("account-link", props.employeeId),
        effectiveFrom: props.account.startsOn,
        attributes: { accountId: props.account.id, employeeId: props.employeeId },
      },
    ]
  }
}
