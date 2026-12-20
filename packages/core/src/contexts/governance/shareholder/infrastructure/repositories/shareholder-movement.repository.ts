import { sql } from "drizzle-orm"
import { shareholderMovements as movements } from "@open-base/core/database/schema/governance/shareholder/shareholders"
import {
  shareholderMovementCommandSchema,
  type ShareholderMovementCommand,
} from "@open-base/core/governance/shareholder/domain/shareholder-command"
import type { ShareholderMovementEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-movement.entity"
import type { StoredShareholderMovement } from "@open-base/core/governance/shareholder/domain/values/shareholder-register.value"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: movements, target: "shareholder_movement" }
const parse = (row: { snapshot_json: string }) =>
  shareholderMovementCommandSchema.parse(JSON.parse(row.snapshot_json))

/** 一度に読む記録の数。 */
const PAGE = 500

export class ShareholderMovementRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /**
   * 異動を一覧する。株主か種類を指せば、その行を含む異動だけを返す。読んだ識別子を監査に残す。
   */
  list(
    query: Readonly<{
      id?: string
      shareholder_id?: string
      class_id?: string
      offset: number
      limit: number
    }>,
  ) {
    const { shareholder_id, class_id, ...page } = query
    const line = (path: string, value: string | undefined) =>
      value === undefined
        ? []
        : [
            sql`EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.lines') line
              WHERE json_extract(line.value, ${path}) = ${value})`,
          ]
    const filters = [...line("$.shareholder_id", shareholder_id), ...line("$.class_id", class_id)]
    return readCatalogRevisions<ShareholderMovementCommand>(
      this.c,
      {
        ...storage,
        predicate: () => sql`0`,
        scope: filters.length ? sql.join(filters, sql` AND `) : undefined,
      },
      { ...page, history: false },
    )
  }

  /**
   * すべての異動を読む。異動を確かめ、ある日の持株を求めるための読み取りで、監査に残すのは返す記録を決めた呼び出し側。
   * 読んだ数を保存と同じバッチで確かめると、読んだ後に足された異動を見落とさない。
   */
  async readAll(): Promise<StoredShareholderMovement[]> {
    const silent = { ...this.c, disclose: async () => {} }
    const rows: StoredShareholderMovement[] = []
    for (let offset = 0; ; offset += PAGE) {
      const page = await readCatalogRevisions<ShareholderMovementCommand>(
        silent,
        { ...storage, predicate: () => sql`0` },
        { offset, limit: PAGE, history: true },
      )
      rows.push(...page)
      if (page.length < PAGE) return rows
    }
  }

  /** 記録済みの異動の最後の有効日。異動が無ければ null。 */
  async readLatestEffectiveOn(): Promise<string | null> {
    const [result] = await this.c.db.batch<{ effective_on: string | null }>([
      toD1Statement(
        this.c.db,
        sql`SELECT max(json_extract(${movements.snapshotJson}, '$.effective_on')) AS effective_on
          FROM ${movements}`,
      ),
      ...this.c.guards,
    ])
    return result?.results[0]?.effective_on ?? null
  }

  /** 読んだ異動の数が保存の時にも変わっていないことを、保存と同じバッチで確かめる文。 */
  requireCount(count: number) {
    return batchGuard(this.c.db, sql`(SELECT count(*) FROM ${movements}) = ${count}`)
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, movements, {
      id,
      key,
      compare: "first",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      existing: current ? parse(current) : null,
    }
  }

  save(
    movement: ShareholderMovementEntity,
    key: string,
    references: readonly D1PreparedStatement[],
  ) {
    return saveCatalogRevision(this.c, storage, { command: movement.snapshot, key, references })
  }
}
