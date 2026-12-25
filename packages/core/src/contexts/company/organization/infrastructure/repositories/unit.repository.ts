import {
  CompanyConflictError,
  type CompanyOperationError,
  CompanyUnavailableError,
} from "@open-base/core/company/kernel/domain/errors"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"
import { UnitEntity } from "@open-base/core/company/organization/domain/entities/unit.entity"
import { UnitDaySql } from "@open-base/core/company/organization/interface/queries/unit-day-sql"
import { PrepareUnitRow } from "@open-base/core/company/revision/interface/operations/prepare-unit-row"
import { RefreshCompanyToday } from "@open-base/core/company/revision/interface/operations/refresh-company-today"
import { ReadCompanyDay } from "@open-base/core/company/revision/interface/queries/read-company-day"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { abortUnless } from "@open-base/core/lib/database/abort-unless"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import { sql, type SQL } from "drizzle-orm"

type Row = Pick<
  UnitEntity,
  "id" | "code" | "name" | "kind" | "parentId" | "membership" | "purpose" | "archivedAt" | "version"
> &
  Readonly<{ isPrivate: number; isUndisclosed: number; isCharted: number; members: string }>

type Ancestry = Readonly<{ unitId: string | null; ancestorId: string }>

/** 集まりを変えるために読み、保存する。 */
export class UnitRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 日付が変わって写しが古ければ、先に作り直す。非公開の印を書く部署の行を、必ずあるようにするため。 */
  async find(id: string): Promise<UnitEntity | null | CompanyUnavailableError> {
    const businessDate = new ResolveCompanyBusinessDateService().resolve({
      now: this.c.var.now().toISOString(),
      timeZone: this.c.env.COMPANY_TIME_ZONE,
    })

    if (businessDate instanceof Error) {
      return this.unavailable(businessDate)
    }

    const refreshed = await new RefreshCompanyToday(this.c).execute({ businessDate })

    if (refreshed instanceof Error) {
      return this.unavailable(refreshed)
    }

    const units = await new ReadCompanyDay(this.c).execute<Row>({
      selection: sql`${new UnitDaySql().execute()}
        SELECT unit.id, unit.code, unit.name, unit.kind, unit.parent_id AS parentId, unit.membership, unit.purpose,
          unit.archived_at AS archivedAt, unit.version, unit.is_private AS isPrivate,
          unit.is_undisclosed AS isUndisclosed, unit.is_charted AS isCharted, (
            SELECT json_group_array(json_object('accountId', account_id, 'role', role,
              'recordsByDefault', json(iif(records_by_default, 'true', 'false'))))
            FROM unit_members WHERE unit_id = unit.id
          ) AS members
        FROM units AS unit WHERE unit.id = ${id}`,
    })

    if (units instanceof Error) {
      return units
    }

    const unit = units[0]

    return unit === undefined
      ? null
      : UnitEntity.restore({
          ...unit,
          isPrivate: unit.isPrivate === 1,
          isUndisclosed: unit.isUndisclosed === 1,
          isCharted: unit.isCharted === 1,
          members: JSON.parse(unit.members),
        })
  }

  /** `unitId` から上へたどって `ancestorId` に着くか。同じ集まりも含む。 */
  async isWithin(props: Ancestry): Promise<boolean | CompanyUnavailableError> {
    try {
      const found = await toD1Statement(
        this.c.env.DB,
        sql`SELECT ${this.within(props)} AS found`,
      ).first<number>("found")

      return found === 1
    } catch (cause) {
      return this.unavailable(cause)
    }
  }

  /**
   * 読んだ版のままなら保存し、版を進めた集まりを返す。変更の前後を監査に残す。
   *
   * 親をたどる輪ができると上の非公開の印が外れるので、同時に親を変えた保存も、同じバッチで断る。
   */
  async save(
    props: Readonly<{ unit: UnitEntity; before: UnitEntity | null }>,
  ): Promise<UnitEntity | CompanyOperationError> {
    const unit = UnitEntity.restore({ ...props.unit, version: props.unit.version + 1 })

    const isUnchanged = sql`(SELECT version FROM company_units WHERE id = ${unit.id})
      IS ${props.before === null ? null : props.unit.version}
      AND NOT ${this.within({ unitId: unit.parentId, ancestorId: unit.id })}`

    try {
      await this.c.env.DB.batch([
        ...this.c.var.revisions.access.guards,
        toD1Statement(
          this.c.env.DB,
          abortUnless({
            database: this.c.var.database,
            condition: isUnchanged,
            reason: "unit_changed",
          }),
        ),
        new PrepareUnitRow(this.c).execute(unit),
        ...this.members(unit).map((statement) => toD1Statement(this.c.env.DB, statement)),
        ...this.c.var.revisions.access.audit({
          targetType: "company_unit",
          targetId: unit.id,
          revision: unit.version,
          action: "company_unit.record.saved",
          ...(props.before === null ? {} : { before: props.before.toAudit() }),
          after: unit.toAudit(),
        }),
      ])

      return unit
    } catch (cause) {
      return isAbortedByGuard(cause, "unit_changed")
        ? new CompanyConflictError("集まりが更新されています。読み直してください", "unit_changed")
        : this.unavailable(cause)
    }
  }

  /** 今の一員と、記録の既定の置き場を書く。部署の一員は発令で決まるので、何も書かない。 */
  private members(unit: UnitEntity): ReadonlyArray<SQL> {
    if (unit.membership === "appointed") {
      return []
    }

    const members = JSON.stringify(unit.members)
    const access = this.c.var.revisions.access

    return [
      sql`DELETE FROM company_unit_members WHERE unit_id = ${unit.id}
        AND account_id NOT IN (SELECT json_extract(value, '$.accountId') FROM json_each(${members}))`,

      // 一人の既定の置き場は一つなので、選んだ人のほかのチームの印を外す。
      sql`UPDATE company_unit_members SET records_by_default = 0 WHERE records_by_default = 1
        AND unit_id <> ${unit.id} AND account_id IN (
          SELECT json_extract(value, '$.accountId') FROM json_each(${members})
          WHERE json_extract(value, '$.recordsByDefault') = 1
        )`,
      sql`INSERT INTO company_unit_members
          (unit_id, account_id, role, records_by_default, added_at, added_by_account_id)
        SELECT ${unit.id}, json_extract(value, '$.accountId'), json_extract(value, '$.role'),
          json_extract(value, '$.recordsByDefault'), ${access.now.toISOString()}, ${access.accountId}
        FROM json_each(${members}) WHERE true
        ON CONFLICT (unit_id, account_id) DO UPDATE SET
          role = excluded.role, records_by_default = excluded.records_by_default`,
    ]
  }

  private within(props: Ancestry): SQL {
    return sql`EXISTS (
      WITH RECURSIVE lineage (id, parent_id) AS (
        SELECT id, parent_id FROM company_units WHERE id = ${props.unitId}
        UNION
        SELECT parent.id, parent.parent_id FROM company_units AS parent JOIN lineage ON parent.id = lineage.parent_id
      )
      SELECT 1 FROM lineage WHERE id = ${props.ancestorId}
    )`
  }

  private unavailable(cause: unknown): CompanyUnavailableError {
    return new CompanyUnavailableError("集まりを読み書きできません", "unit_unavailable", { cause })
  }
}
