export function requireUnbookedFacility(db: D1Database, id: string, now: Date) {
  return db
    .prepare(`SELECT CASE WHEN EXISTS (
 SELECT 1 FROM booking_catalog_revisions b WHERE json_extract(b.snapshot_json,'$.facility_id')=? AND b.revision=1
 AND json_extract(b.snapshot_json,'$.ends_at')>?
 AND NOT EXISTS(SELECT 1 FROM booking_catalog_revisions c WHERE c.record_id=b.record_id AND c.revision=2))
 THEN json_extract('', '$') ELSE 1 END AS ok`)
    .bind(id, now.toISOString())
}
