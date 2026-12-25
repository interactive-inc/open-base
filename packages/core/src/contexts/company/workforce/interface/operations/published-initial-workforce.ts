import type { EmploymentTypeValue } from "@open-base/core/company/kernel/domain/values/employment-type.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { companyWorkforceResourceBindings } from "@open-base/core/database/schema/company/workforce/resource-bindings"
import { sql } from "drizzle-orm"
import { CompanyResourceJournal } from "@open-base/core/company/revision/interface/operations/company-resource-journal"
import { CompanyEmploymentResourceProjection } from "@open-base/core/company/employment/interface/operations/company-employment-resource-projection"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { InitialWorkforceResourcesService } from "@open-base/core/company/workforce/domain/services/initial-workforce-resources.service"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import { CompanyWorkforceResourceProjection } from "@open-base/core/company/workforce/interface/operations/company-workforce-resource-projection"

type Props = Readonly<{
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
  /** 同じバッチで先に書く変更。 */
  earlier?: ReadonlyArray<CompanyChangeValue>
}>

type Publication = Readonly<{
  /** 公開した変更。Account との対応を渡した呼び出し側が、その投影を準備するために使う。 */
  change: CompanyChangeValue
  /** 公開 resource と、人と従業員の投影。発令の行より前に置く。 */
  identityStatements: ReadonlyArray<D1PreparedStatement>
  /** 雇用の投影。発令の行の後、雇用を参照する期間の書込みより前に置く。 */
  employmentStatements: ReadonlyArray<D1PreparedStatement>
  /** binding の確定と会社版の確定。最後に置く。 */
  commitStatements: ReadonlyArray<D1PreparedStatement>
  organizationRevision: number
}>

/**
 * 新しい従業員と最初の雇用を、公開 resource を正本として作る。
 *
 * 従業員と雇用の表、期間は公開 resource の投影として書く。発令の行と改訂番号は呼び出し側が書く。
 * 発令の行は従業員を参照し、期間は発令を参照するので、文を 3 つの位置に分けて返す。
 */
export class PublishedInitialWorkforce {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(props: Props): Promise<Publication | Error> {
    const change = CompanyChangeValue.create({
      commandId: props.commandId,
      actorAccountId: props.actorAccountId,
      expectedRevision: props.expectedOrganizationRevision,
      reason: props.reason,
      recordedAt: props.recordedAt,
      resources: [...new InitialWorkforceResourcesService().initialWorkforceResources(props)],
    })

    if (change instanceof Error) {
      return change
    }

    const journal = await new CompanyResourceJournal(this.c).prepare(change, props.earlier)

    if (journal instanceof Error) {
      return journal
    }

    const identity = await new CompanyWorkforceResourceProjection(this.c).prepareIdentity(change)

    if (identity instanceof Error) {
      return identity
    }

    const employment = change.resources.find((resource) => resource.type === "employment")

    if (employment === undefined) {
      return new Error("initial employment resource is missing")
    }

    const employmentProjection = await new CompanyEmploymentResourceProjection(this.c).prepare({
      resource: employment,
      stagedHistory: [employment],
      change,
      fingerprint: journal.fingerprint,
      revisionOffset: 0,
      recordedBy: { actionId: props.actionId, businessDate: props.businessDate },
    })

    if (employmentProjection instanceof Error) {
      return employmentProjection
    }

    return {
      change,
      identityStatements: [...journal.statements, ...identity],
      employmentStatements: employmentProjection.statements,
      commitStatements: [
        toD1Statement(
          this.c.env.DB,
          sql`UPDATE ${companyWorkforceResourceBindings}
          SET lifecycle_revision = ${props.lifecycleRevision}, last_action_id = ${props.actionId}
          WHERE resource_type = 'employee' AND resource_id = ${props.employeeId}`,
        ),
        abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO ${companyWorkforceResourceBindings}
          (resource_type, resource_id, organization_id, employee_id, resource_revision, lifecycle_revision, last_action_id)
          VALUES ('employment', ${props.employmentId}, ${CompanyOrganizationIdValue.DEFAULT}, ${props.employeeId}, 1, ${props.lifecycleRevision}, ${props.actionId})`,
        ),
        journal.commit,
      ],
      organizationRevision: props.expectedOrganizationRevision + 1,
    }
  }
}
