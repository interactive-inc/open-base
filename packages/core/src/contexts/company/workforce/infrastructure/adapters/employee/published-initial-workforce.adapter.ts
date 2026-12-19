import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { companyWorkforceResourceBindings } from "@open-base/core/database/schema/company/workforce/resource-bindings"
import { sql } from "drizzle-orm"
import { openCompanyResourceJournal } from "@open-base/core/company/revision/interface/operations/open-company-resource-journal"
import { openCompanyEmploymentResourceProjection } from "@open-base/core/company/employment/interface/operations/open-company-employment-resource-projection"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/definitions/calendar-date.definition"
import type { EmploymentType } from "@open-base/core/company/employment/domain/definitions/employment-type.definition"
import { initialWorkforceResources } from "@open-base/core/company/workforce/domain/definitions/initial-workforce-resources.definition"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import { CompanyWorkforceResourceProjectionAdapter } from "@open-base/core/company/workforce/infrastructure/adapters/employee/company-workforce-resource-projection.adapter"
import { drizzle } from "drizzle-orm/d1"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/domain/definitions/company-organization-identity.definition"

type Props = Readonly<{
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
  commandId: string
  actorAccountId: string
  reason: string
  recordedAt: number
  expectedOrganizationRevision: number
  /** 呼び出し側が書く発令。期間の記録元と、binding の最後の発令になる。 */
  actionId: string
  businessDate: string
  /** 発令を書いた後の従業員の改訂番号。 */
  lifecycleRevision: number
}>

export type PublishedInitialWorkforce = Readonly<{
  /** 公開 resource と、人、従業員、Account との対応の投影。発令の行より前に置く。 */
  identityStatements: ReadonlyArray<D1PreparedStatement>
  /** 雇用の投影。発令の行の後、雇用を参照する期間の書込みより前に置く。 */
  employmentStatements: ReadonlyArray<D1PreparedStatement>
  /** binding の確定と会社版の確定。最後に置く。 */
  commitStatements: ReadonlyArray<D1PreparedStatement>
  organizationRevision: number
}>

type Context = D1Database

/**
 * 新しい従業員と最初の雇用を、公開 resource を正本として作る。
 *
 * 従業員と雇用の表、期間は公開 resource の投影として書く。発令の行と改訂番号は呼び出し側が書く。
 * 発令の行は従業員を参照し、期間は発令を参照するので、文を 3 つの位置に分けて返す。
 */
export class PublishedInitialWorkforceAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(props: Props): Promise<PublishedInitialWorkforce | Error> {
    const change = CompanyChangeValue.create({
      commandId: props.commandId,
      actorAccountId: props.actorAccountId,
      expectedRevision: props.expectedOrganizationRevision,
      reason: props.reason,
      recordedAt: props.recordedAt,
      resources: [...initialWorkforceResources(props)],
    })
    if (change instanceof Error) return change
    const journal = await openCompanyResourceJournal({
      database: drizzle(this.c),
      d1: this.c,
    }).prepare(change)
    if (journal instanceof Error) return journal
    const identity = await new CompanyWorkforceResourceProjectionAdapter(this.c).prepareIdentity(
      change,
    )
    if (identity instanceof Error) return identity
    const employment = change.resources.find((resource) => resource.type === "employment")
    if (employment === undefined) return new Error("initial employment resource is missing")
    const employmentStatements = await openCompanyEmploymentResourceProjection(this.c).prepare({
      resource: employment,
      stagedHistory: [employment],
      change,
      fingerprint: journal.fingerprint,
      revisionOffset: 0,
      recordedBy: { actionId: props.actionId, businessDate: props.businessDate },
    })
    if (employmentStatements instanceof Error) return employmentStatements

    return {
      identityStatements: [...journal.statements, ...identity],
      employmentStatements,
      commitStatements: [
        toD1Statement(
          this.c,
          sql`UPDATE ${companyWorkforceResourceBindings}
          SET lifecycle_revision = ${props.lifecycleRevision}, last_action_id = ${props.actionId}
          WHERE resource_type = 'employee' AND resource_id = ${props.employeeId}`,
        ),
        abortWhenPreviousStatementChangedNoRows(this.c),
        toD1Statement(
          this.c,
          sql`INSERT INTO ${companyWorkforceResourceBindings}
          (resource_type, resource_id, organization_id, employee_id, resource_revision, lifecycle_revision, last_action_id)
          VALUES ('employment', ${props.employmentId}, ${COMPANY_DEFAULT_ORGANIZATION_ID}, ${props.employeeId}, 1, ${props.lifecycleRevision}, ${props.actionId})`,
        ),
        journal.commit,
      ],
      organizationRevision: props.expectedOrganizationRevision + 1,
    }
  }
}
