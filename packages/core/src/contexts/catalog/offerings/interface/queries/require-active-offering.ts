/** 保存と同じバッチで最新の版を検査する。対象なし・利用停止なら全体を取り消す。 */
export function requireActiveOffering(db: D1Database, id: string, date: string) {
  return db
    .prepare(`
    SELECT CASE WHEN (
      SELECT json_extract(snapshot_json, '$.status') = 'active' AND coalesce(json_extract(snapshot_json,'$.available_from'),?2) <= ?2
    AND coalesce(json_extract(snapshot_json,'$.available_through'),?2) >= ?2 FROM offering_catalog_revisions
      WHERE record_id = ?1 ORDER BY revision DESC LIMIT 1
    ) IS 1 THEN 1 ELSE json_extract('', '$') END AS ok
  `)
    .bind(id, date)
}
