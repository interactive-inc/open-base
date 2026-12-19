/** 保存と同じバッチで最新の版を検査する。対象なし・利用停止なら全体を取り消す。 */
export function requireActiveCustomer(db: D1Database, id: string, date: string) {
  return db
    .prepare(`
    SELECT CASE WHEN (
      SELECT json_extract(snapshot_json, '$.status') = 'active' AND (
      json_type(snapshot_json, '$.relationships') IS NULL OR EXISTS (
        SELECT 1 FROM json_each(snapshot_json, '$.relationships') link
        WHERE json_extract(link.value,'$.role') = 'customer'
          AND coalesce(json_extract(link.value,'$.starts_on'),?2) <= ?2
          AND coalesce(json_extract(link.value,'$.ends_on'),?2) >= ?2
      )
    ) FROM counterparty_catalog_revisions
      WHERE record_id = ?1 ORDER BY revision DESC LIMIT 1
    ) IS 1 THEN 1 ELSE json_extract('', '$') END AS ok
  `)
    .bind(id, date)
}
