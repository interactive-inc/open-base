import { sql } from "drizzle-orm"
import { shareholderRevisions as shareholders } from "@open-base/core/database/schema/governance/shareholder/shareholders"
import {
  shareholderCommandSchema,
  type ShareholderCommand,
} from "@open-base/core/governance/shareholder/domain/shareholder-command"
import type { ShareholderEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder.entity"
import {
  groupVersions,
  type StoredShareholder,
} from "@open-base/core/governance/shareholder/domain/values/shareholder-register.value"
import { viewShareholder } from "@open-base/core/governance/shareholder/domain/values/shareholder-view.value"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: shareholders, target: "shareholder" }
const parse = (row: { snapshot_json: string }) =>
  shareholderCommandSchema.parse(JSON.parse(row.snapshot_json))

/** 一度に読む版の数。 */
const PAGE = 500

/**
 * 監査に残す対象の名前。個人の株主の氏名と住所を返しうる読み取りは `shareholder_personal` に分け、誰がいつ個人の
 * 情報を読んだかを後から絞り込めるようにする。
 */
export const shareholderDisclosureTarget = (personal: boolean) =>
  personal ? "shareholder_personal" : "shareholder"

export class ShareholderRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /**
   * 名簿の記載の最新の版か、一つの記載のすべての版を、読む人の権限で絞って返す。名前や住所では検索させない。読んだ
   * 識別子と版を監査に残す。
   */
  async list(
    query: Readonly<{ id?: string; history: boolean; offset: number; limit: number }>,
    personal: boolean,
  ) {
    const rows = await readCatalogRevisions<ShareholderCommand>(
      this.c,
      { ...storage, target: shareholderDisclosureTarget(personal), predicate: () => sql`0` },
      query,
    )
    return rows.map((row) => viewShareholder(row, personal))
  }

  /**
   * すべての記載のすべての版を、記載ごとに版の昇順で読む。異動を確かめ、ある日の名簿を組み立てるための読み取りで、
   * 返す前に読んだ記録を監査に残すのは呼び出し側（`disclose`）。
   */
  async readAll(): Promise<Map<string, StoredShareholder[]>> {
    const silent = { ...this.c, disclose: async () => {} }
    const rows: StoredShareholder[] = []
    for (let offset = 0; ; offset += PAGE) {
      const page = await readCatalogRevisions<ShareholderCommand>(
        silent,
        { ...storage, predicate: () => sql`0` },
        { offset, limit: PAGE, history: true },
      )
      rows.push(...page)
      if (page.length < PAGE) return groupVersions(rows)
    }
  }

  /** 返す記載の識別子と版を、返す前に監査に残す。 */
  disclose(records: ReadonlyArray<{ id: string; revision: number }>, personal: boolean) {
    return this.c.disclose(shareholderDisclosureTarget(personal), records)
  }

  /** 記載の最新の版。記録が無ければ null。 */
  async readLatest(id: string) {
    const [result] = await this.c.db.batch<{ snapshot_json: string }>([
      toD1Statement(
        this.c.db,
        sql`SELECT snapshot_json FROM ${shareholders}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
      ),
      ...this.c.guards,
    ])
    const row = result?.results[0]
    return row ? parse(row) : null
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, shareholders, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  save(shareholder: ShareholderEntity, key: string) {
    return saveCatalogRevision(this.c, storage, { command: shareholder.snapshot, key })
  }
}
