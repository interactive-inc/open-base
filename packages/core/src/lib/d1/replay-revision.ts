import { and, eq } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import type { CatalogStorage } from "@open-base/core/lib/d1/catalog-storage"
import type { D1Connection } from "@open-base/core/lib/d1/d1-connection"
import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"

type Props = Readonly<{
  destination: CatalogStorage
  snapshot: string
  key: string
  cause: unknown
  same?:
    | ((
        prior: Readonly<{ record_id: string; revision: number; snapshot_json: string }>,
      ) => Promise<boolean>)
    | undefined
}>

/**
 * 別の要求が先に同じ版を保存していれば、その結果を返す。予定や仕訳の準備中にも同じキーの競合は起きるため、
 * 付随する記録のキーだけで判断せず、元の記録の主体・キー・本文を権限の再検査と一緒に照合する。
 */
export async function replayRevision(db: D1Connection, access: RevisionAccess, props: Props) {
  if (props.cause instanceof ApplicationError && props.cause.code !== "idempotency_key_reused") {
    return null
  }

  const replay = toD1Statement(
    db,
    new QueryBuilder()
      .select({
        record_id: props.destination.table.recordId,
        revision: props.destination.table.revision,
        snapshot_json: props.destination.table.snapshotJson,
      })
      .from(props.destination.table)
      .where(
        and(
          eq(props.destination.table.actorAccountId, access.accountId),
          eq(props.destination.table.idempotencyKey, props.key),
        ),
      ),
  )

  const [result] = await db.batch<{
    record_id: string
    revision: number
    snapshot_json: string
  }>([replay, ...access.guards])

  const prior = result?.results[0]
  if (!prior) {
    return null
  }

  return (props.same ? await props.same(prior) : prior.snapshot_json === props.snapshot)
    ? { id: prior.record_id, revision: prior.revision }
    : new ConflictError("idempotency_key_reused", undefined, { cause: props.cause })
}
