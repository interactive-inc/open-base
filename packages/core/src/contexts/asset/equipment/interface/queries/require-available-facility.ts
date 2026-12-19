export function requireAvailableFacility(db: D1Database, id: string) {
  return db
    .prepare(`SELECT CASE WHEN EXISTS (
 SELECT 1 FROM equipment_catalog_revisions a WHERE a.record_id=?
 AND a.revision=(SELECT max(revision) FROM equipment_catalog_revisions WHERE record_id=a.record_id)
 AND json_extract(a.snapshot_json,'$.kind')='facility' AND json_extract(a.snapshot_json,'$.status')='available')
 THEN 1 ELSE json_extract('', '$') END AS ok`)
    .bind(id)
}
