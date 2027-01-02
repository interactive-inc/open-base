import { and, eq, sql, type SQL } from "drizzle-orm"
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core"

type Props = Readonly<{
  table: Readonly<{
    id: AnySQLiteColumn
    agentId: AnySQLiteColumn
    lastHeartbeatAt: AnySQLiteColumn
    state: AnySQLiteColumn
    nextReportAt: AnySQLiteColumn
    stoppedAt: AnySQLiteColumn
  }>
  agentId: string
  additional: Readonly<Record<string, AnySQLiteColumn>>
  condition?: SQL
}>

/** 実行IDの所有者を替えない。保存順が逆転しても全項目を同じ受信時刻の値にそろえる。 */
export const agentHeartbeats = Object.freeze({
  conflict(props: Props) {
    const incoming = sql`excluded.${sql.identifier(props.table.lastHeartbeatAt.name)}`
    const current = sql`${incoming} >= ${props.table.lastHeartbeatAt}`

    const keepLatest = (column: AnySQLiteColumn) =>
      sql`CASE WHEN ${current} THEN excluded.${sql.identifier(column.name)} ELSE ${column} END`

    return {
      target: props.table.id,
      set: {
        ...Object.fromEntries(
          Object.entries(props.additional).map(([key, column]) => [key, keepLatest(column)]),
        ),
        lastHeartbeatAt: keepLatest(props.table.lastHeartbeatAt),
        nextReportAt: keepLatest(props.table.nextReportAt),
        state: keepLatest(props.table.state),
        stoppedAt: keepLatest(props.table.stoppedAt),
      },
      setWhere: and(eq(props.table.agentId, props.agentId), props.condition),
    }
  },
})
