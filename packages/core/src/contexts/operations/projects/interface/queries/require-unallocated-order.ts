export function requireUnallocatedOrder(db: D1Database, id: string) {
  return db
    .prepare(`
 SELECT CASE WHEN EXISTS (
   SELECT 1 FROM client_project_current WHERE json_extract(snapshot_json,'$.allocation.order_id')=?
    AND json_extract(snapshot_json,'$.status') <> 'cancelled'
 ) THEN json_extract('', '$') ELSE 1 END AS ok
 `)
    .bind(id)
}
