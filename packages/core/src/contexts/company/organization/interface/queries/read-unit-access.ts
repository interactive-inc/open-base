import type { CompanyUnavailableError } from "@open-base/core/company/kernel/domain/errors"
import { UnitDaySql } from "@open-base/core/company/organization/interface/queries/unit-day-sql"
import { ReadCompanyDay } from "@open-base/core/company/revision/interface/queries/read-company-day"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"

type Props = Readonly<{ accountId: string }>

type UnitAccess = Readonly<{
  /** 記録を読めない集まり。 */
  hiddenUnitIds: ReadonlyArray<string>
  /** 記録を置ける集まり。会社の全体と、本人が一員の、閉じていない集まり。 */
  writableUnitIds: ReadonlyArray<string>
  /** 置き場を選ばなかった記録を置く集まり。本人が選んだチーム、主務の部署、会社の全体の順に決める。 */
  defaultUnitId: string | null
}>

/** ある人が、どの集まりの記録を読めず、どの集まりに記録を置けるかを返す。記録を集まりに置く業務の入口が使う。 */
export class ReadUnitAccess {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<UnitAccess | CompanyUnavailableError> {
    const units = await new ReadCompanyDay(this.c).execute<
      Readonly<{ id: string; isHidden: number; isWritable: number; place: number }>
    >({
      selection: sql`${new UnitDaySql().execute()}, mine AS (
          SELECT unit_id, max(role = 'primary') AS is_primary, max(records_by_default) AS is_chosen
          FROM unit_members WHERE account_id = ${props.accountId} GROUP BY unit_id
        )
        SELECT unit.id,
          unit.id IN (SELECT unit_id FROM unit_readers) AND unit.id NOT IN (
            SELECT unit_id FROM unit_readers WHERE reader_unit_id IN (SELECT unit_id FROM mine)
          ) AS isHidden,
          unit.archived_at IS NULL AND (mine.unit_id IS NOT NULL OR (unit.kind = 'COMPANY' AND unit.parent_id IS NULL))
            AS isWritable,
          CASE WHEN mine.is_chosen = 1 THEN 0 WHEN mine.is_primary = 1 THEN 1 ELSE 2 + (unit.kind <> 'COMPANY') END
            AS place
        FROM units AS unit LEFT JOIN mine ON mine.unit_id = unit.id
        ORDER BY place, unit.code, unit.id`,
    })

    if (units instanceof Error) {
      return units
    }

    const writable = units.filter((unit) => unit.isWritable === 1)

    return {
      hiddenUnitIds: units.filter((unit) => unit.isHidden === 1).map((unit) => unit.id),
      writableUnitIds: writable.map((unit) => unit.id),
      defaultUnitId: writable.find((unit) => unit.place < 3)?.id ?? null,
    }
  }
}
