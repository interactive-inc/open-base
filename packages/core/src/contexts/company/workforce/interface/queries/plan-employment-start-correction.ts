import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyEmploymentStartCorrectionValue } from "@open-base/core/company/employment/domain/values/company-employment-start-correction.value"
import { ReadCompanyResourceRevisions } from "@open-base/core/company/revision/interface/queries/read-company-resource-revisions"
import { CompanyWorkforceIdentityStartCorrectionValue } from "@open-base/core/company/workforce/domain/values/company-workforce-identity-start-correction.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"

type Props = Readonly<{
  organizationId: string
  employmentId: string
  expectedRevision: number
  correctsRevision: number
  startsOn: CalendarDate
  commandId: string
  recordedAt: number
}>

type EmploymentStartCorrectionPlan = Readonly<{
  resources: ReadonlyArray<CompanyResourceDraft>
  corrections: ReadonlyArray<CompanyResourceCorrection>
}>

/**
 * 雇用開始日の訂正で追記する人物・従業員・雇用の版を、指定した会社版の全履歴から組み立てる。
 * 雇用が無ければ null を返す。
 */
export class PlanEmploymentStartCorrection {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<EmploymentStartCorrectionPlan | null | Error> {
    const history = await new ReadCompanyResourceRevisions(this.c).execute({
      organizationId: props.organizationId,
      type: "employment",
      resourceId: props.employmentId,
      throughRevision: props.expectedRevision,
    })

    if (history === null || history instanceof Error) {
      return history
    }

    const employment = CompanyEmploymentStartCorrectionValue.create({
      history: history.resources,
      correctsRevision: props.correctsRevision,
      startsOn: props.startsOn,
      commandId: props.commandId,
      recordedAt: props.recordedAt,
    })

    if (employment instanceof Error) {
      return employment
    }

    const employees = await this.readReferenced(
      props,
      "employee",
      history.resources[0]?.attributes["employeeId"],
    )

    if (employees instanceof Error) {
      return employees
    }

    const people = await this.readReferenced(props, "person", employees[0]?.attributes["personId"])

    if (people instanceof Error) {
      return people
    }

    const person = CompanyWorkforceIdentityStartCorrectionValue.create(people, props.startsOn)

    if (person instanceof Error) {
      return person
    }

    const employee = CompanyWorkforceIdentityStartCorrectionValue.create(employees, props.startsOn)

    if (employee instanceof Error) {
      return employee
    }

    return {
      resources: [...person.resources, ...employee.resources, ...employment.resources],
      corrections: [...person.corrections, ...employee.corrections, ...employment.corrections],
    }
  }

  /** 雇用からたどった人物と従業員の全ての版を読む。参照が欠けていれば不正な資源とする。 */
  private async readReferenced(
    props: Props,
    type: "employee" | "person",
    resourceId: unknown,
  ): Promise<
    ReadonlyArray<CompanyResourceDraft & Readonly<{ correctsRevision: number | null }>> | Error
  > {
    if (typeof resourceId !== "string") {
      return new CompanyResourceValidationError("invalid_resource")
    }

    const history = await new ReadCompanyResourceRevisions(this.c).execute({
      organizationId: props.organizationId,
      type,
      resourceId,
      throughRevision: props.expectedRevision,
    })

    if (history === null) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    return history instanceof Error ? history : history.resources
  }
}
