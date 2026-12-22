import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { ResourceRevisionInput } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyEmploymentStartCorrectionValue } from "@open-base/core/company/employment/domain/values/company-employment-start-correction.value"
import { CompanyWorkforceIdentityStartCorrectionValue } from "@open-base/core/company/workforce/domain/values/company-workforce-identity-start-correction.value"
import { readCompanyStartCorrectionHistory } from "@/lib/company/operations/read-company-start-correction-history"
import { readEmploymentStartCorrectionHistory } from "@/lib/company/operations/read-employment-start-correction-history"

type Plan = Readonly<{
  resources: ReadonlyArray<ResourceRevisionInput>
  corrections: ReadonlyArray<CompanyResourceCorrection>
}>

/** 指定した会社版の全雇用履歴を読み、確認済みの開始revisionに対する追記を計画する。 */
export async function planEmploymentStartCorrection(
  input: Readonly<{
    database: D1Database
    organizationId: string
    employmentId: string
    expectedRevision: number
    correctsRevision: number
    startsOn: CalendarDate
    commandId: string
    recordedAt: number
  }>,
): Promise<Plan | null | Error> {
  const history = await readEmploymentStartCorrectionHistory({
    database: input.database,
    organizationId: input.organizationId,
    employmentId: input.employmentId,
    throughRevision: input.expectedRevision,
  })
  if (history === null || history instanceof Error) {
    return history
  }
  const employment = CompanyEmploymentStartCorrectionValue.create({
    history: history.resources,
    correctsRevision: input.correctsRevision,
    startsOn: input.startsOn,
    commandId: input.commandId,
    recordedAt: input.recordedAt,
  })
  if (employment instanceof Error) {
    return employment
  }

  const employeeId = history.resources[0]?.attributes["employeeId"]
  if (typeof employeeId !== "string") {
    return new CompanyResourceValidationError("invalid_resource")
  }
  const employeeHistory = await readCompanyStartCorrectionHistory({
    database: input.database,
    organizationId: input.organizationId,
    type: "employee",
    resourceId: employeeId,
    throughRevision: input.expectedRevision,
  })
  if (employeeHistory === null) {
    return new CompanyResourceValidationError("invalid_resource")
  }
  if (employeeHistory instanceof Error) {
    return employeeHistory
  }
  const personId = employeeHistory.resources[0]?.attributes["personId"]
  if (typeof personId !== "string") {
    return new CompanyResourceValidationError("invalid_resource")
  }
  const personHistory = await readCompanyStartCorrectionHistory({
    database: input.database,
    organizationId: input.organizationId,
    type: "person",
    resourceId: personId,
    throughRevision: input.expectedRevision,
  })
  if (personHistory === null) {
    return new CompanyResourceValidationError("invalid_resource")
  }
  if (personHistory instanceof Error) {
    return personHistory
  }

  const person = CompanyWorkforceIdentityStartCorrectionValue.create(
    personHistory.resources,
    input.startsOn,
  )
  if (person instanceof Error) {
    return person
  }
  const employee = CompanyWorkforceIdentityStartCorrectionValue.create(
    employeeHistory.resources,
    input.startsOn,
  )
  if (employee instanceof Error) {
    return employee
  }
  return {
    resources: [...person.resources, ...employee.resources, ...employment.resources],
    corrections: [...person.corrections, ...employee.corrections, ...employment.corrections],
  }
}
