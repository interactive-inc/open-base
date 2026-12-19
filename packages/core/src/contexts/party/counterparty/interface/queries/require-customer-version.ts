export function requireCustomerVersion(db: D1Database, id: string, revision: number, name: string) {
  return db
    .prepare(`
 SELECT CASE WHEN (
 SELECT revision=?2 AND json_extract(snapshot_json,'$.name')=?3
 FROM counterparty_catalog_revisions WHERE record_id=?1 ORDER BY revision DESC LIMIT 1
 ) IS 1 THEN 1 ELSE json_extract('', '$') END AS ok
 `)
    .bind(id, revision, name)
}
