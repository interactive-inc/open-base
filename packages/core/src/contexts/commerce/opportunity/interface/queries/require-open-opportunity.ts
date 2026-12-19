export function requireOpenOpportunity(db: D1Database, id: string) {
  return db
    .prepare(`
 SELECT CASE WHEN (
   SELECT json_extract(snapshot_json,'$.stage') FROM opportunity_catalog_revisions
   WHERE record_id=? ORDER BY revision DESC LIMIT 1
 ) IN ('lead','qualified','negotiating') THEN 1 ELSE json_extract('', '$') END AS ok
 `)
    .bind(id)
}
