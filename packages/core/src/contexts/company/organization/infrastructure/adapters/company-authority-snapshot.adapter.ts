import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

export class CompanyAuthoritySnapshotAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /**
   * 台帳、組織、発令のどれかが変われば変わる値。従業員番号は、台帳が変わらなくても日付が変わると新しい番号に
   * 替わりうるので、判断に使う番号とアカウントの持ち主も一緒に比べる。
   */
  private snapshotSql(references: string): SQL {
    return sql`SELECT json_array(
  (SELECT json_group_array(revision) FROM (SELECT revision FROM company_organizations ORDER BY id)),
  (SELECT revision FROM company_organization_lifecycle_states WHERE id = 1),
  (SELECT count(*) FROM company_personnel_actions),
  (SELECT json_group_array(json_array(id, code, account_id)) FROM (
    SELECT id, code, account_id FROM company_employees
    WHERE code IN (SELECT value FROM json_each(${references}, '$.employeeCodes'))
      OR account_id IN (SELECT value FROM json_each(${references}, '$.accountIds'))
    ORDER BY id
  ))
) AS snapshot`
  }

  async findSnapshot(
    references = JSON.stringify({ employeeCodes: [], accountIds: [] }),
  ): Promise<string | Error> {
    try {
      const snapshot = await toD1Statement(
        this.c.env.DB,
        this.snapshotSql(references),
      ).first<string>("snapshot")

      return snapshot ?? new Error("Company authority snapshot is unavailable")
    } catch (cause) {
      return cause instanceof Error ? cause : new Error("Company authority snapshot is unavailable")
    }
  }

  requireUnchanged(references: string, snapshot: string) {
    return sql`SELECT CASE WHEN snapshot = ${snapshot} THEN 1 ELSE json_extract('', '$') END AS ok FROM (${this.snapshotSql(references)})`
  }
}
