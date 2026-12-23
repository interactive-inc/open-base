import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"

const TABLES = [
  "company_organization_unit_period_versions",
  "company_organization_units",
  "company_organization_change_operations",
  "company_organization_lifecycle_states",
  "company_organizations",
]

/**
 * 組織の行を試験が自分で登録する会社台帳を作る。
 * 全migrationを適用したDBから、migrationが入れる既定の組織と最上位の組織単位だけを取り除く。
 * 取り除く間だけ対象の表のtriggerを外し、同じ定義で戻す。
 */
export async function createUnregisteredCompanyDatabase(): Promise<D1Database> {
  const database = await createLocalD1Database()
  const triggers = await database
    .prepare(
      `SELECT name, sql FROM sqlite_master WHERE type = 'trigger'
       AND tbl_name IN (${TABLES.map((table) => `'${table}'`).join(", ")}) ORDER BY rowid`,
    )
    .all<{ name: string; sql: string }>()
  await database.batch([
    ...triggers.results.map((trigger) => database.prepare(`DROP TRIGGER "${trigger.name}"`)),
    ...TABLES.filter((table) => table !== "company_organization_lifecycle_states").map((table) =>
      database.prepare(`DELETE FROM ${table}`),
    ),
    database.prepare("UPDATE company_organization_lifecycle_states SET revision = 0"),
    ...triggers.results.map((trigger) => database.prepare(trigger.sql)),
  ])
  return database
}
