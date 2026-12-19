/** 退職済みの所属も記録できるよう、利用停止済みの取引先も含めて存在を検査する。 */
export function requireKnownParties(db: D1Database, ids: readonly string[]) {
  return db
    .prepare(`
 SELECT CASE WHEN EXISTS (
   SELECT 1 FROM json_each(?) party WHERE NOT EXISTS (
     SELECT 1 FROM counterparty_catalog_revisions WHERE record_id = party.value
   )
 ) THEN json_extract('', '$') ELSE 1 END AS ok
 `)
    .bind(JSON.stringify(ids))
}
