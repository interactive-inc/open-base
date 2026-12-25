import type { CompanyUnavailableError } from "@open-base/core/company/kernel/domain/errors"
import { UnitDaySql } from "@open-base/core/company/organization/interface/queries/unit-day-sql"
import { ReadCompanyDay } from "@open-base/core/company/revision/interface/queries/read-company-day"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"

type Props = Readonly<{
  actor: CompanyActorValue
  /** 省くと、全ての集まりを返す。 */
  unitId?: string
}>

type Member = Readonly<{
  accountId: string
  /** 部署は主務（primary）か兼務（concurrent）、チームは持ち主（owner）か一員（member）。 */
  role: "primary" | "concurrent" | "owner" | "member"
  recordsByDefault: boolean
  /** 名簿に居ない人は null。 */
  employeeCode: string | null
  name: string | null
}>

type Row = Readonly<{
  id: string
  code: string
  name: string
  kind: "COMPANY" | "DIVISION" | "DEPARTMENT" | "TEAM" | "OTHER"
  /** 上の集まりが見えない人には null。 */
  parentId: string | null
  /** 発令で一員が決まる部署（appointed）か、持ち主が一員を決めるチーム（chosen）。 */
  membership: "appointed" | "chosen"
  purpose: string
  archivedAt: string | null
  version: number
}>

type Unit = Row &
  Readonly<{
    isPrivate: boolean
    /** この集まりか上の集まりが非公開で、記録を読める人が絞られているか。 */
    isRestricted: boolean
    isUndisclosed: boolean
    isCharted: boolean
    members: ReadonlyArray<Member>
  }>

/**
 * 会社の集まり（部署とチーム）と一員を、部署、チームの順、その中はコードの順で返す。
 * 非公開の集まりも、名前と一員は見せる。存在を見せないチームは、一員と組織を管理する人にだけ返す。
 */
export class ReadUnits {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<ReadonlyArray<Unit> | CompanyUnavailableError> {
    const scope = props.unitId === undefined ? sql`` : sql`WHERE unit.id = ${props.unitId}`

    const units = await new ReadCompanyDay(this.c).execute<
      Row &
        Readonly<{
          isPrivate: number
          isRestricted: number
          isUndisclosed: number
          isCharted: number
          members: string
        }>
    >({
      selection: sql`${new UnitDaySql().execute()}, visible AS (
          SELECT * FROM units WHERE is_undisclosed = 0 OR ${props.actor.managesUnits() ? 1 : 0} = 1
            OR id IN (SELECT unit_id FROM unit_members WHERE account_id = ${props.actor.accountId})
        ),
        listed_members AS (
          SELECT member.unit_id, json_group_array(json_object(
            'accountId', member.account_id, 'role', member.role,
            'recordsByDefault', json(iif(member.records_by_default, 'true', 'false')),
            'employeeCode', employee.code, 'name', employee.name
          )) AS list
          FROM (SELECT * FROM unit_members ORDER BY unit_id, role IN ('primary', 'owner') DESC, account_id) AS member
          LEFT JOIN day_employees AS employee ON employee.account_id = member.account_id
          GROUP BY member.unit_id
        )
        SELECT unit.id, unit.code, unit.name, unit.kind, parent.id AS parentId, unit.membership, unit.purpose,
          unit.archived_at AS archivedAt, unit.version, unit.is_private AS isPrivate,
          unit.id IN (SELECT unit_id FROM unit_readers) AS isRestricted,
          unit.is_undisclosed AS isUndisclosed, unit.is_charted AS isCharted,
          coalesce(listed_members.list, '[]') AS members
        FROM visible AS unit
        LEFT JOIN visible AS parent ON parent.id = unit.parent_id
        LEFT JOIN listed_members ON listed_members.unit_id = unit.id
        ${scope} ORDER BY unit.membership, unit.code, unit.id`,
    })

    if (units instanceof Error) {
      return units
    }

    return units.map((unit) => ({
      ...unit,
      isPrivate: unit.isPrivate === 1,
      isRestricted: unit.isRestricted === 1,
      isUndisclosed: unit.isUndisclosed === 1,
      isCharted: unit.isCharted === 1,
      members: JSON.parse(unit.members),
    }))
  }
}
