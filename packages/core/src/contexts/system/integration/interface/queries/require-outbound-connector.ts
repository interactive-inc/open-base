import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  id: string
  guards: readonly D1PreparedStatement[]
}>

export class RequireOutboundConnector {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const db = this.c.env.DB
    const condition = this.outboundConnector(props.id)

    const result = (
      await db.batch<{ revision: number }>([
        toD1Statement(db, sql`SELECT revision FROM system_connectors WHERE ${condition}`),
        ...props.guards,
      ])
    )[0]

    const current = result?.results[0]

    if (!current) {
      return null
    }

    return {
      revision: current.revision,
      guard: toD1Statement(
        db,
        sql`SELECT CASE WHEN EXISTS(SELECT 1 FROM system_connectors WHERE ${condition} AND revision=${current.revision}) THEN 1 ELSE json_extract('', '$') END AS ok`,
      ),
    }
  }

  private outboundConnector(id: string): SQL {
    return sql`id=${id} AND status='active' AND transport='api' AND direction IN ('outbound','bidirectional')`
  }
}
