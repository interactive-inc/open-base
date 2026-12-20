import { sql, type SQL } from "drizzle-orm"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { CatalogStorage, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/**
 * 版を追記する台帳の一つの記録を、全ての版ごと消す。読んだ最新の版（`expected_revision`）が今も最新であることと、
 * 呼び出し側の検査（参照が無いこと、案件が締められていないことなど）を、削除と同じバッチで確かめる。消したことは同じ
 * バッチで監査イベント（`<target>.record.deleted`）に残す。消した記録の中身は残さない。
 *
 * 削除は冪等キーを取らない。成功した後の再送は記録が無いので `catalog_record_unavailable` を返し、呼び出し側は無い記録
 * として404で答える。消えたことは監査イベントで確かめる。
 *
 * 失敗はバッチの後に最新の版を読み直して分ける。記録が無いか `owner` に当たらなければ `catalog_record_unavailable`、
 * 最新の版が変わっていれば `catalog_revision_conflict`、表の trigger が参照を理由に断れば（`catalog_revision_retained`）
 * `catalog_record_referenced`、呼び出し側の検査が偽になれば `reference_unavailable` を返す。
 */
export async function deleteCatalogRecord(
  context: CatalogStorageContext,
  destination: CatalogStorage,
  input: Readonly<{
    id: string
    expected_revision: number
    /** 消せる人の条件。最新の版の行について、表の列を `${table.snapshotJson}` で差し込んで書く。 */
    owner?: SQL
    /** 削除と同じバッチで先に流す検査の文。偽ならバッチ全体を取り消す（`batchGuard`）。 */
    references?: readonly D1PreparedStatement[]
    /** 版を消す前に同じバッチで流す文。この記録だけを指す従属の記録（確認の記録など）を消すのに使う。 */
    dependents?: readonly D1PreparedStatement[]
    /** 版を消した後に同じバッチで流す文。版が外部キーで指す、記録の識別子だけを持つ行を消すのに使う。 */
    trailing?: readonly D1PreparedStatement[]
  }>,
): Promise<
  | Readonly<{ id: string; deleted_revisions: number }>
  | "catalog_record_unavailable"
  | "catalog_revision_conflict"
  | "catalog_record_referenced"
  | "reference_unavailable"
> {
  const { db, guards } = context
  const { table, target } = destination
  const { id, expected_revision: expected } = input
  const later = sql.identifier("later")
  const latest = sql`${table.recordId} = ${id} AND ${table.revision} = ${expected}`
  const head = [
    ...guards,
    ...(input.references ?? []),
    batchGuard(
      db,
      sql`EXISTS (SELECT 1 FROM ${table} WHERE ${latest}${input.owner ? sql` AND ${input.owner}` : sql``})
        AND NOT EXISTS (SELECT 1 FROM ${table} ${later}
          WHERE ${later}.${sql.identifier(table.recordId.name)} = ${id}
            AND ${later}.${sql.identifier(table.revision.name)} > ${expected})`,
    ),
    ...(input.dependents ?? []),
  ]
  try {
    // 消す版の数は削除の前に数える。削除の件数には、triggerが一緒に消した写しの行も入ることがある。
    const results = await db.batch<{ revisions?: number }>([
      ...head,
      toD1Statement(
        db,
        sql`SELECT count(*) AS revisions FROM ${table} WHERE ${table.recordId} = ${id}`,
      ),
      toD1Statement(db, sql`DELETE FROM ${table} WHERE ${table.recordId} = ${id}`),
      ...(input.trailing ?? []),
      ...context.audit(target, id, expected, `${target}.record.deleted`),
    ])
    return { id, deleted_revisions: results[head.length]?.results[0]?.revisions ?? 0 }
  } catch (error) {
    if (!(error instanceof Error)) throw error
    const [result] = await db.batch<{ revision: number; owned: number }>([
      toD1Statement(
        db,
        sql`SELECT ${table.revision} AS revision, ${input.owner ?? sql`1`} AS owned FROM ${table}
          WHERE ${table.recordId} = ${id} ORDER BY ${table.revision} DESC LIMIT 1`,
      ),
      ...guards,
    ])
    const row = result?.results[0]
    if (!row || row.owned !== 1) return "catalog_record_unavailable"
    if (row.revision !== expected) return "catalog_revision_conflict"
    if (/catalog_revision_retained/.test(error.message)) return "catalog_record_referenced"
    if (/malformed JSON/i.test(error.message)) return "reference_unavailable"
    throw error
  }
}
