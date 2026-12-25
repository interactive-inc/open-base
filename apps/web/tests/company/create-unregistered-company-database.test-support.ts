import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"

/**
 * 組織の行を試験が自分で登録する会社台帳を作る。
 * 全migrationを適用したDBから、migrationが入れる既定の会社だけを取り除く。
 */
export async function createUnregisteredCompanyDatabase(): Promise<D1Database> {
  const database = await createLocalD1Database()
  await database.batch([
    database.prepare("DELETE FROM company_organizations"),
    database.prepare("UPDATE company_organization_lifecycle_states SET revision = 0"),
  ])
  return database
}
