import type { Context } from "@open-base/core/lib/database/execution-context"
import { OpenCompanyWorkforceResourceProjection } from "@open-base/core/company/workforce/interface/operations/open-company-workforce-resource-projection"
import { OpenCompanyResourceJournal } from "@open-base/core/company/revision/interface/operations/open-company-resource-journal"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { EmploymentType } from "@open-base/core/company/employment/lib/employment-type"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

type Employment = Readonly<{
  employeeId: string
  employmentId: string
  employmentType: EmploymentType
  effectiveOn: CalendarDate
  status: "ACTIVE" | "ON_LEAVE"
  actorAccountId: string
  occurredAt: Date
  operationId: string
  reason: string
}>

/** 接続済み従業員への雇用追加を、公開履歴・期間・人事記録と同じtransactionへ載せる。 */
export class AdditionalEmploymentPersistenceAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepareMany(
    inputs: ReadonlyArray<Employment>,
    expectedOrganizationRevision: number,
  ): Promise<ReadonlyArray<D1PreparedStatement> | Error> {
    if (new Set(inputs.map((input) => input.employeeId)).size !== inputs.length) {
      return new Error("one additional employment per employee is required")
    }

    const statements: D1PreparedStatement[] = []

    for (const entry of inputs.entries()) {
      const change = CompanyChangeValue.create({
        commandId: entry[1].operationId,
        actorAccountId: entry[1].actorAccountId,
        expectedRevision: expectedOrganizationRevision + entry[0],
        reason: entry[1].reason,
        recordedAt: entry[1].occurredAt.getTime(),
        resources: [
          {
            organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
            type: "employment",
            id: entry[1].employmentId,
            revision: 1,
            state: "active",
            effectiveFrom: entry[1].effectiveOn,
            effectiveTo: null,
            attributes: {
              employeeId: entry[1].employeeId,
              employmentType: entry[1].employmentType,
              status: entry[1].status,
            },
          },
        ],
      })

      if (change instanceof Error) {
        return change
      }

      const journal = await new OpenCompanyResourceJournal(this.c).prepare(change)

      if (journal instanceof Error) {
        return journal
      }

      const projection = await new OpenCompanyWorkforceResourceProjection(this.c).prepare(
        change,
        journal.fingerprint,
      )

      if (projection instanceof Error) {
        return projection
      }

      statements.push(...journal.statements, ...projection, journal.commit)
    }

    return statements
  }
}
