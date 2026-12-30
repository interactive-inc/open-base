import type { D1Connection } from "@open-base/core/lib/d1/d1-connection"
import type { RevisionPort } from "@open-base/core/lib/d1/revision-port"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, asc, desc, eq, or, sql, type SQL } from "drizzle-orm"
import { alias, QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  PayloadTooLargeError,
} from "@open-base/core/lib/errors"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import type { CatalogStorage } from "@open-base/core/lib/d1/catalog-storage"
import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Row = Readonly<{ revision: number; snapshot_json: string; recorded_at: string }>

/** 一覧の検索語と表の別名 `current` から、業務ごとの絞り込みを作る。 */
type CatalogPredicate = (search: string) => SQL

/** 台帳の版を扱う。照合条件と監査は主体ごとのインスタンスに閉じ込める。 */
export class RevisionStore implements RevisionPort {
  constructor(
    private readonly db: D1Connection,
    private readonly actor?: RevisionAccess,
  ) {}

  forActor(access: RevisionAccess): RevisionStore {
    return new RevisionStore(this.db, access)
  }

  get employeeId(): string {
    const employeeId = this.access.employeeId

    if (!employeeId) {
      throw new ForbiddenError("従業員の確認が必要です", "employee_required")
    }

    return employeeId
  }

  get today(): string {
    const today = this.access.today

    if (!today) {
      throw new ForbiddenError("業務日が必要です", "business_date_required")
    }

    return today
  }

  get access(): RevisionAccess {
    if (!this.actor) {
      throw new ForbiddenError("台帳を利用する主体が指定されていません", "revision_access_required")
    }

    return this.actor
  }

  /**
   * 書込み前に、同じ冪等キーで記録した版と、比べる版を一度に読む。
   * 比べる版は最新（`latest`）か最初（`first`）を選ぶ。`owner` は読める記録を所有者で絞る。`head` を渡すと、最新の版を
   * 最新の版の表と記録の識別子と版で結んで読む。
   */
  async load(
    table: CatalogStorage["table"],
    input: Readonly<{
      id: string
      key: string
      compare: "latest" | "first"
      owner?: SQL
      head?: NonNullable<CatalogStorage["head"]>
    }>,
  ): Promise<Readonly<{ replay: Row | null; current: Row | null }>> {
    const guards = this.access.guards
    const accountId = this.access.accountId

    const columns = {
      revision: table.revision,
      snapshot_json: table.snapshotJson,
      recorded_at: table.recordedAt,
    }

    const compared = new QueryBuilder().select(columns).from(table)

    const batch = await this.db.batch<Row>([
      toD1Statement(
        this.db,
        new QueryBuilder()
          .select(columns)
          .from(table)
          .where(
            and(
              eq(table.actorAccountId, accountId),
              eq(table.idempotencyKey, input.key),
              input.owner,
            ),
          ),
      ),
      toD1Statement(
        this.db,
        input.compare === "first"
          ? compared.where(and(eq(table.recordId, input.id), eq(table.revision, 1), input.owner))
          : input.head
            ? compared
                .innerJoin(
                  input.head,
                  and(
                    eq(input.head.recordId, table.recordId),
                    eq(input.head.revision, table.revision),
                  ),
                )
                .where(and(eq(input.head.recordId, input.id), input.owner))
            : compared
                .where(and(eq(table.recordId, input.id), input.owner))
                .orderBy(desc(table.revision))
                .limit(1),
      ),
      ...guards,
    ])

    const replay = batch[0]
    const current = batch[1]

    return { replay: replay?.results[0] ?? null, current: current?.results[0] ?? null }
  }

  /**
   * 台帳の版を一覧する。表には別名 `current` を付けるので、絞り込みと並べ方は `current` で外側の行を参照できる。履歴を
   * 求めないときは最新の版だけを返し、`head` を持つ台帳は最新の版の表と記録の識別子と版で結び、持たない台帳は版の最大と
   * 比べる。
   *
   * 記録の識別子の順に並べる。`head` を持つ台帳は最新の版の表の識別子で並べるので、頁の大きさだけ読んで止まる。別の順に
   * 並べるときと、版の表の索引の順に読むときは `order` を渡す。
   */
  async read<Record extends { expected_revision: number }>(
    source: CatalogStorage & { predicate: CatalogPredicate; scope?: SQL; order?: SQL },
    query: CatalogQuery,
  ) {
    const current = alias(source.table, "current")
    const latest = alias(source.table, "latest")

    const conditions = [
      source.scope,
      query.id === undefined ? undefined : eq(current.recordId, query.id),
      query.ids === undefined
        ? undefined
        : sql`${current.recordId} IN (SELECT value FROM json_each(${JSON.stringify(query.ids)}))`,
      query.search === undefined
        ? undefined
        : or(
            sql`instr(lower(json_extract(${current.snapshotJson}, '$.name')), lower(${query.search})) > 0`,
            source.predicate(query.search),
          ),
      query.history || source.head
        ? undefined
        : eq(
            current.revision,
            new QueryBuilder()
              .select({ revision: sql<number>`max(${latest.revision})` })
              .from(latest)
              .where(eq(latest.recordId, current.recordId)),
          ),
    ]

    const selected = new QueryBuilder()
      .select({
        record_id: current.recordId,
        revision: current.revision,
        snapshot_json: current.snapshotJson,
        actor_account_id: current.actorAccountId,
        recorded_at: current.recordedAt,
        request_id: current.requestId,
      })
      .from(current)

    const head = query.history ? undefined : source.head

    const statement = toD1Statement(
      this.db,
      (head
        ? selected.innerJoin(
            head,
            and(eq(head.recordId, current.recordId), eq(head.revision, current.revision)),
          )
        : selected
      )
        .where(and(...conditions))
        .orderBy(
          ...(source.order
            ? [source.order, asc(current.recordId)]
            : [asc((head ?? current).recordId)]),
          desc(current.revision),
        )
        .limit(query.limit)
        .offset(query.offset),
    )

    const batch = await this.db.batch<{
      record_id: string
      revision: number
      snapshot_json: string
      actor_account_id: string
      recorded_at: string
      request_id: string
    }>([statement, ...this.access.guards])

    const result = batch[0]

    if (!result) {
      throw new Error("catalog_read_unavailable")
    }

    if (source.target !== null) {
      await this.access.disclose(
        source.target,
        result.results.map((row) => ({ id: row.record_id, revision: row.revision })),
      )
    }

    return result.results.map((row) => {
      const metadata = omitKeys(row, ["snapshot_json"])
      const record = omitKeys(JSON.parse(row.snapshot_json) as Record, ["expected_revision"])

      return { ...record, ...metadata }
    })
  }

  async save(
    destination: CatalogStorage,
    input: {
      command: { id: string; expected_revision: number }
      key: string
      references?: readonly D1PreparedStatement[]
      /**
       * 同じ冪等キーで先に保存した版が、この版と同じ内容かを決める。既定は保存した文字列の一致。暗号化した項目を持つ表は、
       * 暗号文がnonceで毎回変わるため、開いて比べる関数を渡す。
       */
      same?: (
        prior: Readonly<{ record_id: string; revision: number; snapshot_json: string }>,
      ) => Promise<boolean>
      /** 版を記録した後に同じバッチで流す文。足した版を指す記録に使う。 */
      after?: readonly D1PreparedStatement[]
    },
  ) {
    const guards = this.access.guards
    const accountId = this.access.accountId
    const requestId = this.access.requestId
    const now = this.access.now
    const snapshot = JSON.stringify(input.command)
    const revision = input.command.expected_revision + 1

    const audit =
      destination.target === null
        ? []
        : this.access.audit({
            targetType: destination.target,
            targetId: input.command.id,
            revision,
            action: `${destination.target}.record.saved`,
          })

    const columns = [
      destination.table.recordId,
      destination.table.revision,
      destination.table.actorAccountId,
      destination.table.requestId,
      destination.table.idempotencyKey,
      destination.table.recordedAt,
      destination.table.snapshotJson,
    ].map((column) => sql.identifier(column.name))

    const values = [
      input.command.id,
      revision,
      accountId,
      requestId,
      input.key,
      now.toISOString(),
      snapshot,
    ]

    const insert = toD1Statement(
      this.db,
      sql`INSERT INTO ${destination.table} (${sql.join(columns, sql`, `)}) VALUES (${sql.join(
        values.map((value) => sql`${value}`),
        sql`, `,
      )})`,
    )

    try {
      await this.db.batch([
        ...guards,
        ...(input.references ?? []),
        insert,
        ...(input.after ?? []),
        ...audit,
      ])

      return { id: input.command.id, revision }
    } catch (error) {
      const replay = toD1Statement(
        this.db,
        new QueryBuilder()
          .select({
            record_id: destination.table.recordId,
            revision: destination.table.revision,
            snapshot_json: destination.table.snapshotJson,
          })
          .from(destination.table)
          .where(
            and(
              eq(destination.table.actorAccountId, accountId),
              eq(destination.table.idempotencyKey, input.key),
            ),
          ),
      )

      const batch = await this.db.batch<{
        record_id: string
        revision: number
        snapshot_json: string
      }>([replay, ...guards])

      const result = batch[0]
      const prior = result?.results[0]

      if (prior) {
        return (input.same ? await input.same(prior) : prior.snapshot_json === snapshot)
          ? { id: prior.record_id, revision: prior.revision }
          : new ConflictError("idempotency_key_reused", undefined, { cause: error })
      }

      if (
        input.references?.length &&
        error instanceof Error &&
        /malformed JSON|integer overflow/i.test(error.message)
      ) {
        return new ConflictError("reference_unavailable", undefined, { cause: error })
      }

      if (error instanceof Error && /constraint|catalog_revision_conflict/i.test(error.message)) {
        return new ConflictError("catalog_write_conflict", undefined, { cause: error })
      }

      // 要求の本文は受け付けても、承認の本文などを足した版が一行に入らないことがある。
      if (error instanceof Error && /SQLITE_TOOBIG/.test(error.message)) {
        throw new PayloadTooLargeError(
          "記録が、保存できる大きさを超えています",
          "record_too_large",
          { cause: error },
        )
      }

      throw error
    }
  }

  /**
   * 版を追記する台帳の一つの記録を、全ての版ごと消す。読んだ最新の版（`expected_revision`）が今も最新であることと、
   * 呼び出し側の検査（参照が無いこと、案件が締められていないことなど）を、削除と同じバッチで確かめる。監査の対象を
   * 持つ台帳は、消したことを同じバッチで監査イベント（`<target>.record.deleted`）に残す。消した記録の中身は残さない。
   *
   * 削除は冪等キーを取らない。成功した後の再送は記録が無いので `catalog_record_unavailable` を返し、呼び出し側は無い記録
   * として404で答える。
   *
   * 最新の版は、台帳が `head` を持てば最新の版の表で、持たなければ版の最大で確かめる。消した版の最新の版の表の行は、
   * 版の表の trigger が一緒に消す。
   *
   * 失敗はバッチの後に最新の版を読み直して分ける。記録が無いか `owner` に当たらなければ `catalog_record_unavailable`、
   * 最新の版が変わっていれば `catalog_revision_conflict`、表の trigger が参照を理由に断れば（`catalog_revision_retained`）
   * `catalog_record_referenced`、呼び出し側の検査が偽になれば `reference_unavailable` を返す。
   */
  async delete(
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
  ): Promise<Readonly<{ id: string; deleted_revisions: number }> | NotFoundError | ConflictError> {
    const guards = this.access.guards
    const expected = input.expected_revision
    const latest = isLatestCatalogRevision(destination, destination.table)

    const head = [
      ...guards,
      ...(input.references ?? []),
      batchGuard(
        this.db,
        sql`EXISTS (SELECT 1 FROM ${destination.table} WHERE ${destination.table.recordId} = ${input.id} AND ${destination.table.revision} = ${expected}
          AND ${latest}${input.owner ? sql` AND ${input.owner}` : sql``})`,
      ),
      ...(input.dependents ?? []),
    ]

    try {
      // 消す版の数は削除の前に数える。削除の件数には、triggerが一緒に消した写しの行も入ることがある。
      const results = await this.db.batch<{ revisions?: number }>([
        ...head,
        toD1Statement(
          this.db,
          sql`SELECT count(*) AS revisions FROM ${destination.table} WHERE ${destination.table.recordId} = ${input.id}`,
        ),
        toD1Statement(
          this.db,
          sql`DELETE FROM ${destination.table} WHERE ${destination.table.recordId} = ${input.id}`,
        ),
        ...(input.trailing ?? []),
        ...(destination.target === null
          ? []
          : this.access.audit({
              targetType: destination.target,
              targetId: input.id,
              revision: expected,
              action: `${destination.target}.record.deleted`,
            })),
      ])

      return { id: input.id, deleted_revisions: results[head.length]?.results[0]?.revisions ?? 0 }
    } catch (error) {
      if (!(error instanceof Error)) {
        throw error
      }

      const batch = await this.db.batch<{ revision: number; owned: number }>([
        toD1Statement(
          this.db,
          sql`SELECT ${destination.table.revision} AS revision, ${input.owner ?? sql`1`} AS owned FROM ${destination.table}
            WHERE ${destination.table.recordId} = ${input.id} AND ${latest}`,
        ),
        ...guards,
      ])

      const result = batch[0]
      const row = result?.results[0]

      if (!row || row.owned !== 1) {
        return new NotFoundError("catalog_record_not_found", undefined, { cause: error })
      }

      if (row.revision !== expected) {
        return new ConflictError("catalog_revision_conflict", undefined, { cause: error })
      }

      if (/catalog_revision_retained/.test(error.message)) {
        return new ConflictError("catalog_record_referenced", undefined, { cause: error })
      }

      if (/malformed JSON/i.test(error.message)) {
        return new ConflictError("reference_unavailable", undefined, { cause: error })
      }

      throw error
    }
  }

  async loadEmployee<T>(
    table: CatalogStorage["table"],
    employeeId: string,
    id: string,
    key: string,
    decode: (value: unknown) => T,
  ) {
    const loaded = await this.load(table, {
      id,
      key,
      compare: "latest",
      owner: sql`json_extract(${table.snapshotJson}, '$.employee_id') = ${employeeId}`,
    })

    return {
      replay: loaded.replay
        ? {
            snapshot: decode(JSON.parse(loaded.replay.snapshot_json)),
            revision: loaded.replay.revision,
          }
        : null,
      previous: loaded.current ? decode(JSON.parse(loaded.current.snapshot_json)) : null,
      recordedAt: loaded.current?.recorded_at,
    }
  }

  /** 指定した版の記録を読む。版 0 はまだ記録が無いことを表す。 */
  async snapshot<T>(
    table: CatalogStorage["table"],
    input: Readonly<{ id: string; revision: number }>,
    decode: (value: unknown) => T,
  ): Promise<T | null> {
    if (input.revision === 0) {
      return null
    }

    const statement = toD1Statement(
      this.db,
      new QueryBuilder()
        .select({ snapshot_json: table.snapshotJson })
        .from(table)
        .where(and(eq(table.recordId, input.id), eq(table.revision, input.revision))),
    )

    const batch = await this.db.batch<{ snapshot_json: string }>([statement, ...this.access.guards])
    const result = batch[0]
    const row = result?.results[0]

    return row ? decode(JSON.parse(row.snapshot_json)) : null
  }
}
