import { getTableName, sql } from "drizzle-orm"
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import {
  envelopeKeyId,
  resealEnvelope,
  type JsonSealerPort,
  type SealedEnvelope,
} from "@open-base/core/lib/crypto/json-sealer"
import { UnavailableError } from "@open-base/core/lib/errors"

/**
 * 封筒（`$.sealed`）を持つ表。`column` は封筒を入れたJSONの列、`id` と `revision` は暗号文を結び付けた行の識別子と版の
 * 列。版の列を持たない表は、結び付けた版の数を `revision` に置く。結び付け先の表の名前は表の名前そのもの。
 */
export type SealedRowsTarget = Readonly<{
  table: SQLiteTable
  column: SQLiteColumn
  id: SQLiteColumn
  revision: SQLiteColumn | number
}>

/** 一度に暗号化し直す行の上限。一行につき確かめる文と更新する文の二つをバッチに並べる。 */
export const RESEAL_BATCH_LIMIT = 50

/** 監査に残す一度の暗号化し直し。鍵の識別子と行の数だけを持つ。 */
export type ResealSummary = Readonly<{ fromKeyId: number; toKeyId: number; rows: number }>

export type ResealResult = Readonly<{
  fromKeyId: number
  /** 暗号化し直した鍵の識別子。暗号化し直す行が無ければ null。 */
  toKeyId: number | null
  resealed: ReadonlyArray<Readonly<{ table: string; rows: number }>>
  /** 暗号化し直した後に、まだ元の鍵の識別子を使う行の数。 */
  remaining: number
}>

type Row = Readonly<{ id: string; revision: number; stored: string }>

const keyIdOf = (target: SealedRowsTarget) => sql`json_extract(${target.column}, '$.sealed.kid')`

/** 版の列か、版の列を持たない表の結び付けた版の数。 */
const revisionOf = (target: SealedRowsTarget) => sql`${target.revision}`

/** 行を指す条件。版の列を持たない表は識別子だけで指す。 */
const rowOf = (target: SealedRowsTarget, row: Row) =>
  typeof target.revision === "number"
    ? sql`${target.id} = ${row.id}`
    : sql`${target.id} = ${row.id} AND ${target.revision} = ${row.revision}`

/** 鍵の識別子を使う行の数を、表ごとに一つの値で数える文。 */
const remainingOf = (targets: ReadonlyArray<SealedRowsTarget>, keyId: number) =>
  sql.join(
    targets.map(
      (target) => sql`(SELECT count(*) FROM ${target.table} WHERE ${keyIdOf(target)} = ${keyId})`,
    ),
    sql` + `,
  )

/** 鍵の識別子を使う行の数を表ごとに返す。鍵を一覧から外してよいかを、すべての表で0になったことで確かめる。 */
export async function countSealedRows(
  db: D1Database,
  targets: ReadonlyArray<SealedRowsTarget>,
  keyId: number,
) {
  const results = await db.batch<{ count: number }>(
    targets.map((target) =>
      toD1Statement(
        db,
        sql`SELECT count(*) AS count FROM ${target.table} WHERE ${keyIdOf(target)} = ${keyId}`,
      ),
    ),
  )
  return targets.map((target, index) => ({
    table: getTableName(target.table),
    rows: Number(results[index]?.results[0]?.count ?? 0),
  }))
}

/**
 * 元の鍵の識別子を使う行を、表の順に `limit` 行まで今の鍵で暗号化し直す。行ごとに古い封筒と新しい封筒をどちらも開いて
 * 同じ値であることを確かめ、確かめられない行が一つでもあれば何も書かずに失敗を返す。書き込みは一つのバッチで、行ごとに
 * 読んだ封筒のままであることを確かめる文と封筒だけを替える文、監査の一行（`audit`）、残りの行の数を数える文を並べる。
 * 別の実行が同じ行を先に暗号化し直していれば、バッチ全体を取り消す。暗号化し直した行は元の鍵の識別子を使わないので、
 * 同じ入力で呼び直すと残りの行だけを進め、残りが無ければ何も書かない。
 */
export async function resealSealedRows(
  c: Readonly<{ db: D1Database; sealer: JsonSealerPort }>,
  targets: ReadonlyArray<SealedRowsTarget>,
  input: Readonly<{ fromKeyId: number; limit: number }>,
  audit: (summary: ResealSummary) => D1PreparedStatement,
): Promise<ResealResult | UnavailableError> {
  const found = await c.db.batch<Row>(
    targets.map((target) =>
      toD1Statement(
        c.db,
        sql`SELECT ${target.id} AS id, ${revisionOf(target)} AS revision, ${target.column} AS stored
          FROM ${target.table} WHERE ${keyIdOf(target)} = ${input.fromKeyId}
          ORDER BY ${target.id}, ${revisionOf(target)} LIMIT ${input.limit}`,
      ),
    ),
  )
  let budget = input.limit
  const picked = targets.map((target, index) => {
    const rows = (found[index]?.results ?? []).slice(0, Math.max(0, budget))
    budget -= rows.length
    return { target, rows }
  })
  if (budget === input.limit)
    return { fromKeyId: input.fromKeyId, toKeyId: null, resealed: [], remaining: 0 }

  const statements: D1PreparedStatement[] = []
  let toKeyId: number | null = null
  for (const { target, rows } of picked)
    for (const row of rows) {
      const table = getTableName(target.table)
      const stored = JSON.parse(row.stored) as Record<string, unknown>
      const previous = stored.sealed as SealedEnvelope
      if (envelopeKeyId(previous) !== input.fromKeyId)
        return new UnavailableError(`${table} の封筒の形が不正です`, "sealed_json_envelope_invalid")
      const next = await resealEnvelope(c.sealer, previous, {
        table,
        id: row.id,
        revision: row.revision,
      })
      if (next instanceof Error)
        return new UnavailableError(`${table} の行を暗号化し直せません`, next.code, {
          cause: next,
        })
      if (toKeyId !== null && next.kid !== toKeyId)
        return new UnavailableError("今の鍵が途中で変わりました", "sealed_json_key_unknown")
      toKeyId = next.kid
      // 平文の項目の並びを変えず、封筒だけを替える。triggerは封筒のほかの項目が同じことを確かめる。
      const replaced = JSON.stringify({ ...stored, sealed: next })
      statements.push(
        batchGuard(
          c.db,
          sql`EXISTS (SELECT 1 FROM ${target.table} WHERE ${rowOf(target, row)}
            AND ${keyIdOf(target)} = ${input.fromKeyId}
            AND json_extract(${target.column}, '$.sealed.iv') = ${previous.iv})`,
        ),
        toD1Statement(
          c.db,
          sql`UPDATE ${target.table} SET ${sql.identifier(target.column.name)} = ${replaced}
            WHERE ${rowOf(target, row)}`,
        ),
      )
    }
  if (toKeyId === null)
    return { fromKeyId: input.fromKeyId, toKeyId: null, resealed: [], remaining: 0 }
  const rows = input.limit - budget
  const results = await c.db.batch<{ count: number }>([
    ...statements,
    audit({ fromKeyId: input.fromKeyId, toKeyId, rows }),
    toD1Statement(c.db, sql`SELECT ${remainingOf(targets, input.fromKeyId)} AS count`),
  ])
  return {
    fromKeyId: input.fromKeyId,
    toKeyId,
    resealed: picked
      .filter(({ rows }) => rows.length > 0)
      .map(({ target, rows }) => ({ table: getTableName(target.table), rows: rows.length })),
    remaining: Number(results.at(-1)?.results[0]?.count ?? 0),
  }
}

/** 暗号化し直す入力。元の鍵の識別子は1以上の整数、一度の行の数は1から `RESEAL_BATCH_LIMIT` まで。 */
export function isResealInput(input: Readonly<{ fromKeyId: number; limit: number }>) {
  return (
    Number.isSafeInteger(input.fromKeyId) &&
    input.fromKeyId >= 1 &&
    input.fromKeyId <= 2147483647 &&
    Number.isSafeInteger(input.limit) &&
    input.limit >= 1 &&
    input.limit <= RESEAL_BATCH_LIMIT
  )
}
