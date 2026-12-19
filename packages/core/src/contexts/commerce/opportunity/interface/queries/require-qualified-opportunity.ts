export function requireQualifiedOpportunity(db: D1Database, id: string, customer: string) {
  return db
    .prepare(`
 SELECT CASE WHEN (
   SELECT json_extract(snapshot_json,'$.stage') IN ('qualified','negotiating')
   AND json_extract(snapshot_json,'$.customer_id')=?2
   FROM opportunity_catalog_revisions WHERE record_id=?1 ORDER BY revision DESC LIMIT 1
 ) IS 1 THEN 1 ELSE json_extract('', '$') END AS ok
 `)
    .bind(id, customer)
}
