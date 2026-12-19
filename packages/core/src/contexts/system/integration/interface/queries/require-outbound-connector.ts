import { sql, type SQL } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

export async function requireOutboundConnector(
  db: D1Database,
  id: string,
  guards: readonly D1PreparedStatement[],
) {
  const [result] = await db.batch<{ revision: number }>([
    toD1Statement(db, sql`SELECT revision FROM system_connectors WHERE ${outboundConnector(id)}`),
    ...guards,
  ])
  const current = result?.results[0]
  if (!current) return null
  return {
    revision: current.revision,
    guard: toD1Statement(
      db,
      sql`SELECT CASE WHEN EXISTS(SELECT 1 FROM system_connectors WHERE ${outboundConnector(id)} AND revision=${current.revision}) THEN 1 ELSE json_extract('', '$') END AS ok`,
    ),
  }
}

function outboundConnector(id: string): SQL {
  return sql`id=${id} AND status='active' AND transport='api' AND direction IN ('outbound','bidirectional')`
}
