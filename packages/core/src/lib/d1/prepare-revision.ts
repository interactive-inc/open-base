import { sql } from "drizzle-orm"
import type { CatalogStorage } from "@open-base/core/lib/d1/catalog-storage"
import type { D1Connection } from "@open-base/core/lib/d1/d1-connection"
import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  destination: CatalogStorage
  command: { id: string; expected_revision: number }
  key: string
}>

/** 版と監査の文をまとめて準備する。呼び出し側が同じ主体の guards をバッチの先頭に一度だけ並べる。 */
export function prepareRevision(db: D1Connection, access: RevisionAccess, props: Props) {
  const revision = props.command.expected_revision + 1
  const snapshot = JSON.stringify(props.command)
  const audit =
    props.destination.target === null
      ? []
      : access.audit({
          targetType: props.destination.target,
          targetId: props.command.id,
          revision,
          action: `${props.destination.target}.record.saved`,
        })
  const columns = [
    props.destination.table.recordId,
    props.destination.table.revision,
    props.destination.table.actorAccountId,
    props.destination.table.requestId,
    props.destination.table.idempotencyKey,
    props.destination.table.recordedAt,
    props.destination.table.snapshotJson,
  ].map((column) => sql.identifier(column.name))
  const insert = toD1Statement(
    db,
    sql`INSERT INTO ${props.destination.table} (${sql.join(columns, sql`, `)})
        VALUES (${props.command.id}, ${revision}, ${access.accountId}, ${access.requestId},
          ${props.key}, ${access.now.toISOString()}, ${snapshot})`,
  )
  return { revision, snapshot, insert, audit }
}
