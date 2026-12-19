/** 同一バッチに組み込む文を準備する。実行と監査は呼び出し元がまとめる。 */
export const reconciliationJobs = Object.freeze({
  prepareFinishReconciliation(database: D1Database): D1PreparedStatement {
    return database.prepare(`UPDATE system_batch_jobs SET status = ?2, finished_at = ?3, message = ?4
           WHERE id = ?1 AND status = 'running'`)
  },

  prepareFailReconciliation(database: D1Database): D1PreparedStatement {
    return database.prepare(`UPDATE system_batch_jobs SET status = 'failed', finished_at = ?2, message = ?3
         WHERE name = ?1 AND status = 'running' AND started_at <= ?4`)
  },

  prepareStartReconciliation(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO system_batch_jobs (id, name, status, started_at)
         SELECT ?1, ?2, 'running', ?3
         WHERE NOT EXISTS (
           SELECT 1 FROM system_batch_jobs WHERE name = ?2 AND status = 'running'
         )`)
  },
})
