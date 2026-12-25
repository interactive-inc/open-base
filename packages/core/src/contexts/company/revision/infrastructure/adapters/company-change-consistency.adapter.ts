import {
  CompanyConflictError,
  CompanyResourceValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import { CompanyChangeConsistencyValue } from "@open-base/core/company/revision/domain/values/company-change-consistency.value"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import { CompanyLedgerVersionValue } from "@open-base/core/company/revision/domain/values/company-ledger-version.value"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql, type SQL } from "drizzle-orm"
import { z } from "zod"

type Props = Readonly<{
  change: CompanyChangeValue
  /** 同じバッチで先に書く変更。まだ保存されていないが、この変更はそれに続く。 */
  earlier: ReadonlyArray<CompanyChangeValue>
}>

type Lookup = CompanyChangeConsistencyValue["surroundings"][number]

const rowSchema = z.object({
  resource_type: z.string().refine(ResourceRevisionValue.isType),
  resource_id: z.string(),
  revision: z.number().int().positive(),
  state: z.enum(["active", "void"]),
  effective_from: z.string().refine(CalendarDateValue.isValid),
  effective_to: z.string().refine(CalendarDateValue.isValid).nullable(),
  attributes_json: z.string(),
  corrects_revision: z.number().int().positive().nullable(),
})

/**
 * 変更が触れた記録と、その参照先と、それを指す記録だけを台帳から読み、保存の前に整合を確かめる。
 *
 * 読んだ後に台帳が変わっても、会社の版が進んでいるので保存が止まる。ここでの確かめをDBで繰り返さない。
 */
export class CompanyChangeConsistencyAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<CompanyResourceValidationError | CompanyConflictError | Error | null> {
    try {
      const organizationId = props.change.organizationId
      const stored = new Map<string, CompanyLedgerVersionValue>()
      const corrections = new Map<string, CompanyResourceCorrection>()

      const read = async (
        conditions: ReadonlyArray<SQL>,
      ): Promise<CompanyChangeConsistencyValue> => {
        const results =
          conditions.length === 0
            ? []
            : await this.c.env.DB.batch(
                conditions.map((condition) =>
                  toD1Statement(
                    this.c.env.DB,
                    sql`SELECT resource_type, resource_id, revision, state, effective_from, effective_to,
                      attributes_json, corrects_revision
                    FROM company_resource_revisions WHERE organization_id = ${organizationId} AND ${condition}`,
                  ),
                ),
              )

        for (const row of z.array(rowSchema).parse(results.flatMap((result) => result.results))) {
          const key = JSON.stringify([row.resource_type, row.resource_id, row.revision])

          if (stored.has(key)) {
            continue
          }

          stored.set(
            key,
            new CompanyLedgerVersionValue({
              organizationId,
              type: row.resource_type,
              id: row.resource_id,
              revision: row.revision,
              state: row.state,
              effectiveFrom: row.effective_from,
              effectiveTo: row.effective_to,
              attributes: z.record(z.string(), z.unknown()).parse(JSON.parse(row.attributes_json)),
            }),
          )

          if (row.corrects_revision !== null) {
            corrections.set(key, {
              type: row.resource_type,
              id: row.resource_id,
              revision: row.revision,
              correctsRevision: row.corrects_revision,
            })
          }
        }

        return new CompanyChangeConsistencyValue({
          change: props.change,
          versions: [...stored.values(), ...props.earlier.flatMap((change) => change.resources)],
          corrections: [
            ...corrections.values(),
            ...props.earlier.flatMap((change) => change.corrections),
          ],
        })
      }

      const organization = await toD1Statement(
        this.c.env.DB,
        sql`SELECT revision FROM company_organizations WHERE id = ${organizationId}`,
      ).first<{ revision: number }>()

      if ((organization?.revision ?? 0) + props.earlier.length !== props.change.expectedRevision) {
        return new CompanyConflictError("会社の記録が更新されています", "company_revision_conflict")
      }

      if (await this.usesTeamId(props.change)) {
        return new CompanyResourceValidationError("unit_id_in_use")
      }

      const touched = await read([
        sql`(resource_type, resource_id) IN (
          SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]')
          FROM json_each(${JSON.stringify(props.change.resources.map((item) => [item.type, item.id]))})
        )`,
      ])

      const surrounded = await read([
        ...this.toConditions(organizationId, touched.surroundings),
        ...(touched.managers.length === 0
          ? []
          : [this.managementChain(organizationId, touched.managers)]),
      ])

      const dependents = this.toConditions(organizationId, surrounded.dependents)

      return (dependents.length === 0 ? surrounded : await read(dependents)).violation
    } catch (cause) {
      return new Error("Company ledger consistency is unavailable", { cause })
    }
  }

  /** 書く部署の識別子を、チームが使っているか。今日の部署の表はチームも並べて持つので、書くとチームの行が部署に変わる。 */
  private async usesTeamId(change: CompanyChangeValue): Promise<boolean> {
    const unitIds = change.resources
      .filter((resource) => resource.type === "organization-unit")
      .map((resource) => resource.readText("organizationUnitId"))

    if (unitIds.length === 0) {
      return false
    }

    const team = await toD1Statement(
      this.c.env.DB,
      sql`SELECT id FROM company_units WHERE membership = 'chosen'
        AND id IN (SELECT value FROM json_each(${JSON.stringify(unitIds)})) LIMIT 1`,
    ).first()

    return team !== null
  }

  /** 一つの属性の値で記録を選び、選んだ記録は全ての版を読む。値を変えた後の版を落とすと、期間が閉じない。 */
  private toConditions(organizationId: string, lookups: ReadonlyArray<Lookup>): ReadonlyArray<SQL> {
    const groups = new Map<string, Lookup>()

    for (const lookup of lookups) {
      const key = JSON.stringify([lookup.type, lookup.attribute, lookup.values === null])
      const values = groups.get(key)?.values

      groups.set(key, {
        ...lookup,
        values: lookup.values === null ? null : [...new Set([...(values ?? []), ...lookup.values])],
      })
    }

    return [...groups.values()].map((lookup) => {
      const type = sql`resource_type = ${lookup.type}`
      const values = sql`(SELECT value FROM json_each(${JSON.stringify(lookup.values)}))`

      if (lookup.values === null) {
        return type
      }

      return lookup.attribute === null
        ? sql`${type} AND resource_id IN ${values}`
        : sql`${type} AND resource_id IN (
            SELECT candidate.resource_id FROM company_resource_revisions AS candidate
            WHERE candidate.organization_id = ${organizationId} AND candidate.resource_type = ${lookup.type}
              AND json_extract(candidate.attributes_json, ${sql.raw(`'$.${lookup.attribute}'`)}) IN ${values}
          )`
    })
  }

  /** 上長を上へたどって届く関係だけを読む。 */
  private managementChain(organizationId: string, managerIds: ReadonlyArray<string>): SQL {
    return sql`resource_type = 'reporting-relation' AND resource_id IN (
      WITH RECURSIVE chain(employee_id, resource_id) AS (
        SELECT value, NULL FROM json_each(${JSON.stringify(managerIds)})
        UNION
        SELECT json_extract(relation.attributes_json, '$.managerEmployeeId'), relation.resource_id
        FROM chain JOIN company_resource_revisions AS relation
          ON relation.organization_id = ${organizationId} AND relation.resource_type = 'reporting-relation'
          AND json_extract(relation.attributes_json, '$.employeeId') = chain.employee_id
      )
      SELECT resource_id FROM chain WHERE resource_id IS NOT NULL
    )`
  }
}
