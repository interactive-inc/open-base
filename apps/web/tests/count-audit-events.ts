/** 対象の記録について、操作の名前ごとに監査イベントの件数を数える。削除が監査に残ったかを確かめる。 */
export function countAuditEvents(db: D1Database, action: string, targetId: string) {
  return db
    .prepare("SELECT count(*) AS count FROM system_audit_events WHERE action = ? AND target_id = ?")
    .bind(action, targetId)
    .first<number>("count")
}
