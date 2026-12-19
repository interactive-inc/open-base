/** 各明細の品名と版を検証する。価格は見積ごとの提示条件なので標準価格で上書きしない。 */
export function requireCurrentOfferings(
  db: D1Database,
  items: readonly { offering_id: string; offering_revision: number; offering_name: string }[],
  date: string,
) {
  const references = items.map(({ offering_id, offering_revision, offering_name }) => ({
    id: offering_id,
    revision: offering_revision,
    name: offering_name,
  }))
  return db
    .prepare(`
 SELECT CASE WHEN EXISTS (
   SELECT 1 FROM json_each(?1) item
   WHERE (SELECT revision=json_extract(item.value,'$.revision')
     AND json_extract(snapshot_json,'$.name')=json_extract(item.value,'$.name')
     AND json_extract(snapshot_json,'$.status')='active'
     AND coalesce(json_extract(snapshot_json,'$.available_from'),?2)<=?2
     AND coalesce(json_extract(snapshot_json,'$.available_through'),?2)>=?2
     FROM offering_catalog_revisions WHERE record_id=json_extract(item.value,'$.id')
     ORDER BY revision DESC LIMIT 1) IS NOT 1
 ) THEN json_extract('', '$') ELSE 1 END AS ok
 `)
    .bind(JSON.stringify(references), date)
}
