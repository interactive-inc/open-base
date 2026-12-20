import { and, desc, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { regulationRevisions as regulations } from "@open-base/core/database/schema/governance/regulation/regulations"
import {
  regulationApprovalPayloadOf,
  regulationSnapshotSchema,
  type RegulationEntity,
  type RegulationSnapshot,
} from "@open-base/core/governance/regulation/domain/entities/regulation.entity"
import type { RegulationKind } from "@open-base/core/governance/regulation/domain/regulation-command"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogQuery, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: regulations, target: "regulation" }
const parse = (row: { snapshot_json: string }) =>
  regulationSnapshotSchema.parse(JSON.parse(row.snapshot_json))

export type RegulationQuery = CatalogQuery &
  Readonly<{
    status?: RegulationSnapshot["status"]
    kind?: RegulationKind
    /** 最後に確定した版の終了日がこの日までの規程に絞る。協定の更新の時期を探すのに使う。 */
    expires_by?: string
  }>

export class RegulationRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 検索語は題名に一致させる。下書きの版には、承認に回す本文を付ける。 */
  async list(query: RegulationQuery) {
    const conditions: SQL[] = []
    if (query.status !== undefined)
      conditions.push(sql`json_extract(current.snapshot_json, '$.status') = ${query.status}`)
    if (query.kind !== undefined)
      conditions.push(sql`json_extract(current.snapshot_json, '$.kind') = ${query.kind}`)
    if (query.expires_by !== undefined)
      conditions.push(
        sql`json_extract(current.snapshot_json, '$.established.effective_until') <= ${query.expires_by}`,
      )
    const rows = await readCatalogRevisions<RegulationSnapshot>(
      this.c,
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.title')), lower(${search})) > 0`,
        scope: conditions.length ? sql.join(conditions, sql` AND `) : undefined,
      },
      query,
    )
    return rows.map((row) => {
      const {
        record_id: _id,
        revision,
        actor_account_id: _actor,
        recorded_at: _time,
        request_id: _request,
        ...snapshot
      } = row
      const parsed = regulationSnapshotSchema.parse({
        ...snapshot,
        expected_revision: revision - 1,
      })
      return { ...row, approval_payload: regulationApprovalPayloadOf(parsed) }
    })
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, regulations, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
      recordedAt: current?.recorded_at ?? null,
    }
  }

  /** 最新の版と、指定した版を一度に読む。版を指定しなければ最新の版だけを読む。 */
  async find(id: string, revision: number | null) {
    const { db, guards } = this.c
    const read = (condition: SQL | undefined) =>
      toD1Statement(
        db,
        new QueryBuilder()
          .select({ revision: regulations.revision, snapshot_json: regulations.snapshotJson })
          .from(regulations)
          .where(and(eq(regulations.recordId, id), condition))
          .orderBy(desc(regulations.revision))
          .limit(1),
      )
    const [head, picked] = await db.batch<{ revision: number; snapshot_json: string }>([
      read(undefined),
      read(revision === null ? sql`0` : eq(regulations.revision, revision)),
      ...guards,
    ])
    const latest = head?.results[0]
    const chosen = picked?.results[0]
    return {
      head: latest ? parse(latest) : null,
      target: chosen ? parse(chosen) : null,
    }
  }

  save(regulation: RegulationEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, {
      command: regulation.snapshot,
      key,
      references,
    })
  }
}
