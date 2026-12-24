import type { D1Connection } from "@open-base/core/lib/d1/d1-connection"
import { getTableName, sql } from "drizzle-orm"
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core"
import type { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"
import { SealedEnvelope } from "@open-base/core/lib/crypto/sealed-envelope"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { UnavailableError } from "@open-base/core/lib/errors"

/**
 * 封筒（`$.sealed`）を持つ表。`column` は封筒を入れたJSONの列、`id` と `revision` は暗号文を結び付けた行の識別子と版の
 * 列。版の列を持たない表は、結び付けた版の数を `revision` に置く。結び付け先の表の名前は表の名前そのもの。
 */
type Target = Readonly<{
  table: SQLiteTable
  column: SQLiteColumn
  id: SQLiteColumn
  revision: SQLiteColumn | number
}>

type Row = Readonly<{ id: string; revision: number; stored: string }>

/** 監査に残す一度の暗号化し直し。鍵の識別子と行の数だけを持つ。 */
type ResealSummary = Readonly<{ fromKeyId: number; toKeyId: number; rows: number }>

type ResealResult = Readonly<{
  fromKeyId: number
  /** 暗号化し直した鍵の識別子。暗号化し直す行が無ければ null。 */
  toKeyId: number | null
  resealed: ReadonlyArray<Readonly<{ table: string; rows: number }>>
  /** 暗号化し直した後に、まだ元の鍵の識別子を使う行の数。 */
  remaining: number
}>

/** 封筒を持つ行。鍵を替えるときに、元の鍵を使う行を数え、今の鍵で暗号化し直す。 */
export class SealedRows {
  constructor(
    private readonly db: D1Connection,
    private readonly targets: ReadonlyArray<Target>,
  ) {
    Object.freeze(this)
  }

  /** 鍵の識別子を使う行の数を表ごとに返す。鍵を一覧から外してよいかを、すべての表で0になったことで確かめる。 */
  async count(keyId: number) {
    const results = await this.db.batch<{ count: number }>(
      this.targets.map((target) =>
        toD1Statement(
          this.db,
          sql`SELECT count(*) AS count FROM ${target.table} WHERE ${this.keyIdOf(target)} = ${keyId}`,
        ),
      ),
    )

    return this.targets.map((target, index) => ({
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
  async reseal(
    sealer: JsonSealer,
    input: Readonly<{ fromKeyId: number; limit: number }>,
    audit: (summary: ResealSummary) => D1PreparedStatement,
  ): Promise<ResealResult | UnavailableError> {
    const found = await this.db.batch<Row>(
      this.targets.map((target) =>
        toD1Statement(
          this.db,
          sql`SELECT ${target.id} AS id, ${this.revisionOf(target)} AS revision, ${target.column} AS stored
            FROM ${target.table} WHERE ${this.keyIdOf(target)} = ${input.fromKeyId}
            ORDER BY ${target.id}, ${this.revisionOf(target)} LIMIT ${input.limit}`,
        ),
      ),
    )

    let budget = input.limit

    const picked = this.targets.map((target, index) => {
      const rows = (found[index]?.results ?? []).slice(0, Math.max(0, budget))

      budget -= rows.length

      return { target, rows }
    })

    if (budget === input.limit) {
      return { fromKeyId: input.fromKeyId, toKeyId: null, resealed: [], remaining: 0 }
    }

    const statements: D1PreparedStatement[] = []
    let toKeyId: number | null = null

    for (const { target, rows } of picked) {
      for (const row of rows) {
        const table = getTableName(target.table)
        const stored = JSON.parse(row.stored) as Record<string, unknown>
        const previous = SealedEnvelope.parse(stored.sealed)

        if (previous === null || previous.kid !== input.fromKeyId) {
          return new UnavailableError(
            `${table} の封筒の形が不正です`,
            "sealed_json_envelope_invalid",
          )
        }

        const next = await sealer.reseal(previous, {
          table,
          id: row.id,
          revision: row.revision,
        })

        if (next instanceof Error) {
          return new UnavailableError(`${table} の行を暗号化し直せません`, next.code, {
            cause: next,
          })
        }

        if (toKeyId !== null && next.kid !== toKeyId) {
          return new UnavailableError("今の鍵が途中で変わりました", "sealed_json_key_unknown")
        }

        toKeyId = next.kid

        // 平文の項目の並びを変えず、封筒だけを替える。triggerは封筒のほかの項目が同じことを確かめる。
        const replaced = JSON.stringify({ ...stored, sealed: next })

        statements.push(
          batchGuard(
            this.db,
            sql`EXISTS (SELECT 1 FROM ${target.table} WHERE ${this.rowOf(target, row)}
              AND ${this.keyIdOf(target)} = ${input.fromKeyId}
              AND json_extract(${target.column}, '$.sealed.iv') = ${previous.iv})`,
          ),
          toD1Statement(
            this.db,
            sql`UPDATE ${target.table} SET ${sql.identifier(target.column.name)} = ${replaced}
              WHERE ${this.rowOf(target, row)}`,
          ),
        )
      }
    }

    if (toKeyId === null) {
      return { fromKeyId: input.fromKeyId, toKeyId: null, resealed: [], remaining: 0 }
    }

    const rows = input.limit - budget

    const results = await this.db.batch<{ count: number }>([
      ...statements,
      audit({ fromKeyId: input.fromKeyId, toKeyId, rows }),
      toD1Statement(this.db, sql`SELECT ${this.remainingOf(input.fromKeyId)} AS count`),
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

  private keyIdOf(target: Target) {
    return sql`json_extract(${target.column}, '$.sealed.kid')`
  }

  /** 版の列か、版の列を持たない表の結び付けた版の数。 */
  private revisionOf(target: Target) {
    return sql`${target.revision}`
  }

  /** 行を指す条件。版の列を持たない表は識別子だけで指す。 */
  private rowOf(target: Target, row: Row) {
    return typeof target.revision === "number"
      ? sql`${target.id} = ${row.id}`
      : sql`${target.id} = ${row.id} AND ${target.revision} = ${row.revision}`
  }

  /** 鍵の識別子を使う行の数を、すべての表で一つの値に足す文。 */
  private remainingOf(keyId: number) {
    return sql.join(
      this.targets.map(
        (target) =>
          sql`(SELECT count(*) FROM ${target.table} WHERE ${this.keyIdOf(target)} = ${keyId})`,
      ),
      sql` + `,
    )
  }
}
