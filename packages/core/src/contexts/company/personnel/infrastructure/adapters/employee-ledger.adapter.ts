import {
  CompanyUnexpectedError,
  type CompanyOperationError,
} from "@open-base/core/company/kernel/domain/errors"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import { EmployeeHistoryEntity } from "@open-base/core/company/personnel/domain/entities/employee-history.entity"
import { LedgerRecordValue } from "@open-base/core/company/personnel/domain/values/ledger-record.value"
import { PersonnelReferencesValue } from "@open-base/core/company/personnel/domain/values/personnel-references.value"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyEmployeeProfileSql } from "@open-base/core/company/workforce/interface/queries/company-employee-profile-sql"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { z } from "zod"

type Props = Readonly<{
  /** 入社前で台帳にまだ無い従業員は、履歴が空になる。 */
  employeeId: EmployeeId
  /** 従業員のコードを読む日。 */
  on: CalendarDate
}>

type Ledger = Readonly<{
  history: EmployeeHistoryEntity
  references: PersonnelReferencesValue
  revisions: Readonly<{
    companyRevision: number
    organizationRevision: number
    employeeRevision: number
  }>
}>

const rowSchema = z.object({
  resource_type: z.string().refine((value) => ResourceRevisionValue.isType(value)),
  resource_id: z.string(),
  revision: z.number().int().positive(),
  state: z.enum(["active", "void"]),
  effective_from: z.string().refine(CalendarDateValue.isValid),
  effective_to: z.string().refine(CalendarDateValue.isValid).nullable(),
  attributes_json: z
    .string()
    .transform((json) => z.record(z.string(), z.unknown()).parse(JSON.parse(json))),
})

const versionSchema = rowSchema.extend({
  command_id: z.string(),
  corrects_revision: z.number().int().positive().nullable(),
})

/** 発令を当てる従業員の、台帳の全ての版と、発令が指す部署、従業員、責任の定義を、一度に読む。 */
export class EmployeeLedgerAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async read(props: Props): Promise<Ledger | CompanyOperationError> {
    try {
      const results = await this.c.env.DB.batch(
        [
          sql`SELECT
              (SELECT revision FROM company_organizations WHERE id = ${CompanyOrganizationIdValue.DEFAULT}) AS company,
              (SELECT revision FROM company_organization_lifecycle_states WHERE id = 1) AS organization,
              (SELECT revision FROM company_employee_lifecycle_revisions
                WHERE employee_id = ${props.employeeId}) AS employee`,
          this.versions(props.employeeId),
          sql`SELECT resource_type, resource_id, revision, state, effective_from, effective_to, attributes_json
            FROM company_resource_heads
            WHERE organization_id = ${CompanyOrganizationIdValue.DEFAULT}
              AND resource_type IN ('organization-unit', 'responsibility', 'authority-scope')
            ORDER BY resource_type, resource_id`,
          sql`${new CompanyEmployeeProfileSql().execute({ businessDate: props.on })}
            SELECT id, employee_code AS code FROM employee_profiles
            WHERE employee_code IS NOT NULL ORDER BY id`,
        ].map((statement) => toD1Statement(this.c.env.DB, statement)),
      )

      const revision = z.number().int().nonnegative().nullable()

      const revisions = z
        .object({ company: revision, organization: revision, employee: revision })
        .parse(results[0]?.results[0])

      const references = z.array(rowSchema).parse(results[2]?.results)

      return {
        history: new EmployeeHistoryEntity({
          employeeId: props.employeeId,
          records: this.toRecords(z.array(versionSchema).parse(results[1]?.results)),
        }),
        references: new PersonnelReferencesValue({
          units: references.flatMap(
            (row) => OrganizationUnitPeriodValue.fromResource(this.toResource(row)) ?? [],
          ),
          employees: z
            .array(z.object({ id: z.string(), code: z.string() }))
            .parse(results[3]?.results)
            .map((employee) => ({
              id: WorkforceIdValue.restore("employee", employee.id),
              code: employee.code,
            })),
          definitions: references
            .filter((row) => row.resource_type !== "organization-unit")
            .map((row) => this.toResource(row)),
        }),
        revisions: {
          companyRevision: revisions.company ?? 0,
          organizationRevision: revisions.organization ?? 0,
          employeeRevision: revisions.employee ?? 0,
        },
      }
    } catch (cause) {
      return new CompanyUnexpectedError("従業員ライフサイクルの読み取りに失敗しました", { cause })
    }
  }

  /**
   * 申請から台帳を読み直した版までに、発令が依存する記録が変わったか。変更後に
   * 対象や符号が差し替わっている場合も拾うため、変更された記録だけを履歴に結ぶ。
   */
  async referencesChanged(
    props: Readonly<{
      base: number
      current: number
      employeeId: string
      employeeCode: string
      departmentCode: string | null
      managerCode: string | null
      managerId: string | null
      positionId: string | null
    }>,
  ) {
    const ids = JSON.stringify([props.employeeId, props.managerId].filter(Boolean))

    return (
      (await toD1Statement(
        this.c.env.DB,
        sql`SELECT EXISTS (
      SELECT 1 FROM company_resource_revisions delta
      WHERE delta.organization_id = ${CompanyOrganizationIdValue.DEFAULT}
        AND delta.organization_revision > ${props.base} AND delta.organization_revision <= ${props.current}
        AND EXISTS (
          SELECT 1 FROM company_resource_revisions fact
          WHERE fact.organization_id = delta.organization_id AND fact.resource_type = delta.resource_type
            AND fact.resource_id = delta.resource_id
            AND (fact.revision = delta.revision OR fact.revision = delta.revision - 1 OR fact.revision = delta.corrects_revision)
            AND (
              (fact.resource_type='employee' AND (fact.resource_id IN (SELECT value FROM json_each(${ids}))
                OR json_extract(fact.attributes_json,'$.employeeCode') IN (${props.employeeCode},${props.managerCode})))
              OR (fact.resource_type IN ('employment','assignment','reporting-relation','grade-assignment','office-assignment','organizational-authority','collective-body-membership')
                AND json_extract(fact.attributes_json,'$.employeeId') IN (SELECT value FROM json_each(${ids})))
              OR (fact.resource_type = 'responsibility-assignment' AND json_extract(fact.attributes_json,'$.holderId') IN (SELECT value FROM json_each(${ids})))
              OR (fact.resource_type = 'organization-unit' AND json_extract(fact.attributes_json,'$.code') = ${props.departmentCode})
              OR (fact.resource_type = 'position' AND fact.resource_id = ${props.positionId})
            )
        )
    ) AS changed`,
      ).first<number>("changed")) !== 0
    )
  }

  /** この従業員のものか、この従業員を上長や責任者とする記録の、全ての版。 */
  private versions(employeeId: string): SQL {
    const candidates = [
      [
        "$.employeeId",
        [
          "employment",
          "assignment",
          "reporting-relation",
          "grade-assignment",
          "office-assignment",
          "organizational-authority",
          "collective-body-membership",
        ],
      ],
      ["$.managerEmployeeId", ["reporting-relation"]],
      ["$.holderId", ["responsibility-assignment"]],
    ] as const

    // path は索引の式と同じ文字列でないと索引に当たらない。値は上の固定の一覧だけから作る。
    return sql`SELECT resource_type, resource_id, revision, state, effective_from, effective_to,
        attributes_json, command_id, corrects_revision
      FROM company_resource_revisions
      WHERE organization_id = ${CompanyOrganizationIdValue.DEFAULT} AND (resource_type, resource_id) IN (${sql.join(
        candidates.map(
          (candidate) => sql`SELECT candidate.resource_type, candidate.resource_id
            FROM company_resource_revisions AS candidate
            WHERE candidate.organization_id = ${CompanyOrganizationIdValue.DEFAULT}
              AND candidate.resource_type IN (SELECT value FROM json_each(${JSON.stringify(candidate[1])}))
              AND json_extract(candidate.attributes_json, ${sql.raw(`'${candidate[0]}'`)}) = ${employeeId}`,
        ),
        sql` UNION `,
      )})
      ORDER BY resource_type, resource_id, revision`
  }

  private toRecords(
    rows: ReadonlyArray<z.infer<typeof versionSchema>>,
  ): ReadonlyArray<LedgerRecordValue> {
    const records = new Map<string, z.infer<typeof versionSchema>[]>()

    for (const row of rows) {
      const key = JSON.stringify([row.resource_type, row.resource_id])

      records.set(key, [...(records.get(key) ?? []), row])
    }

    return [...records.values()].map((versions) =>
      LedgerRecordValue.restore({
        type: versions[0]!.resource_type,
        id: versions[0]!.resource_id,
        versions: versions.map((row) => ({
          resource: this.toResource(row),
          commandId: row.command_id,
          correctsRevision: row.corrects_revision,
        })),
      }),
    )
  }

  private toResource(row: z.infer<typeof rowSchema>): ResourceRevisionValue {
    const resource = ResourceRevisionValue.restore({
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      type: row.resource_type,
      id: row.resource_id,
      revision: row.revision,
      state: row.state,
      effectiveFrom: row.effective_from,
      effectiveTo: row.effective_to,
      attributes: row.attributes_json,
    })

    if (resource instanceof Error) {
      throw resource
    }

    return resource
  }
}
