export async function requireOutboundConnector(
  db: D1Database,
  id: string,
  guards: readonly D1PreparedStatement[],
) {
  const predicate =
    "id=? AND status='active' AND transport='api' AND direction IN ('outbound','bidirectional')"
  const [result] = await db.batch<{ revision: number }>([
    db.prepare(`SELECT revision FROM system_connectors WHERE ${predicate}`).bind(id),
    ...guards,
  ])
  const current = result?.results[0]
  if (!current) return null
  return {
    revision: current.revision,
    guard: db
      .prepare(
        `SELECT CASE WHEN EXISTS(SELECT 1 FROM system_connectors WHERE ${predicate} AND revision=?) THEN 1 ELSE json_extract('', '$') END AS ok`,
      )
      .bind(id, current.revision),
  }
}
