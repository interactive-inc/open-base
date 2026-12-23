import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { companyWorkforceResourceBindings } from "@open-base/core/database/schema/company/workforce/resource-bindings"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CompanyEffectiveResourceRevisionSql } from "@open-base/core/company/revision/interface/queries/company-effective-resource-revision-sql"

const rowSchema = z.object({
  organization_revision: z.number().int().nonnegative(),
  person_revision: z.number().int().positive(),
  effective_revision: z.number().int().positive(),
  person_id: z.string(),
  employee_code: z.string().nullable(),
  effective_from: z.string().date(),
  effective_to: z.string().date().nullable(),
  attributes_json: z.string(),
})
const attributesSchema = z
  .object({
    officialName: z.string(),
    email: z.string().nullable().optional(),
    phone: z.string().nullable().optional(),
  })
  .strict()

type Props = Readonly<{
  employeeId: string
  effectiveOn: string
  organizationRevision?: number
}>

type EmployeeProfileSnapshot = Readonly<{
  version: Readonly<{
    employeeId: string
    organizationRevision: number
    personRevision: number
    effectiveOn: string
  }>
  employeeCode: string | null
  person: ResourceRevisionValue
}>

/**
 * 人物表示と編集対象の版を、一つの会社snapshotから読む。
 * 従業員と人物の版は正本の時点参照と同じ規則で選び、訂正された版を表示と部分変更の基準にしない。
 */
export class ReadEmployeeProfileSnapshot {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<EmployeeProfileSnapshot | null | Error> {
    try {
      // 版の選び方は別名と会社版の列だけを埋め込む固定の条件。値を含まない。
      const effective = sql.raw(
        new CompanyEffectiveResourceRevisionSql().execute({
          alias: "resource",
          organizationRevision: "snapshot.revision",
        }),
      )

      const row = await toD1Statement(
        this.c.env.DB,
        sql`WITH snapshot AS (
        SELECT ${props.organizationRevision === undefined ? sql`revision` : sql`${props.organizationRevision}`} AS revision FROM company_organizations
        WHERE id = ${CompanyOrganizationIdValue.DEFAULT}${props.organizationRevision === undefined ? sql`` : sql` AND revision >= ${props.organizationRevision}`}
      ), employee AS (
        SELECT resource.* FROM company_resource_revisions AS resource
        JOIN company_workforce_resource_bindings AS binding
          ON binding.organization_id = resource.organization_id
          AND binding.resource_id = resource.resource_id AND binding.resource_type = 'employee'
        CROSS JOIN snapshot
        WHERE binding.employee_id = ${props.employeeId} AND resource.organization_id = ${CompanyOrganizationIdValue.DEFAULT}
          AND resource.resource_type = 'employee' AND resource.organization_revision <= snapshot.revision
          AND resource.effective_from <= ${props.effectiveOn}
          AND ${effective}
        ORDER BY resource.effective_from DESC, resource.revision DESC LIMIT 1
      ), person AS (
        SELECT resource.* FROM company_resource_revisions AS resource CROSS JOIN snapshot
        JOIN employee ON resource.resource_id = json_extract(employee.attributes_json, '$.personId')
        WHERE resource.organization_id = ${CompanyOrganizationIdValue.DEFAULT} AND resource.resource_type = 'person'
          AND resource.organization_revision <= snapshot.revision AND resource.effective_from <= ${props.effectiveOn}
          AND employee.state = 'active' AND (employee.effective_to IS NULL OR employee.effective_to > ${props.effectiveOn})
          AND ${effective}
        ORDER BY resource.effective_from DESC, resource.revision DESC LIMIT 1
      ) SELECT snapshot.revision AS organization_revision,
        (SELECT max(revision) FROM company_resource_revisions
          WHERE organization_id = ${CompanyOrganizationIdValue.DEFAULT} AND resource_type = 'person'
            AND resource_id = person.resource_id AND organization_revision <= snapshot.revision) AS person_revision,
        person.revision AS effective_revision, person.resource_id AS person_id,
        json_extract(employee.attributes_json, '$.employeeCode') AS employee_code,
        person.effective_from, person.effective_to, person.attributes_json
      FROM snapshot CROSS JOIN employee CROSS JOIN person
      WHERE person.state = 'active' AND (person.effective_to IS NULL OR person.effective_to > ${props.effectiveOn})`,
      ).first<unknown>()

      if (row === null) {
        if (props.organizationRevision === undefined) {
          const binding = await toD1Statement(
            this.c.env.DB,
            sql`SELECT 1 AS present FROM ${companyWorkforceResourceBindings} WHERE employee_id = ${props.employeeId} AND resource_type = 'employee'`,
          ).first<unknown>()

          if (binding !== null) {
            return new Error("bound employee has no effective public profile")
          }
        }

        return null
      }

      const parsed = rowSchema.safeParse(row)

      if (!parsed.success) {
        return parsed.error
      }

      const values = parsed.data
      const attributes = attributesSchema.safeParse(JSON.parse(values.attributes_json))

      if (!attributes.success) {
        return attributes.error
      }

      const person = ResourceRevisionValue.create({
        organizationId: CompanyOrganizationIdValue.DEFAULT,
        type: "person",
        id: values.person_id,
        revision: values.effective_revision,
        state: "active",
        effectiveFrom: CalendarDateValue.restore(values.effective_from),
        effectiveTo:
          values.effective_to === null ? null : CalendarDateValue.restore(values.effective_to),
        attributes: {
          officialName: attributes.data.officialName,
          ...(attributes.data.email === undefined ? {} : { email: attributes.data.email }),
          ...(attributes.data.phone === undefined ? {} : { phone: attributes.data.phone }),
        },
      })

      if (person instanceof Error) {
        return person
      }

      return {
        version: {
          employeeId: props.employeeId,
          organizationRevision: values.organization_revision,
          personRevision: values.person_revision,
          effectiveOn: props.effectiveOn,
        },
        employeeCode: values.employee_code,
        person,
      }
    } catch (cause) {
      return new Error("failed to read employee profile snapshot", { cause })
    }
  }
}
