import { sql } from "drizzle-orm"
import { shareholderClassRevisions as classes } from "@open-base/core/database/schema/governance/shareholder/shareholders"
import {
  shareClassCommandSchema,
  type ShareClassCommand,
} from "@open-base/core/governance/shareholder/domain/shareholder-command"
import type { ShareClassEntity } from "@open-base/core/governance/shareholder/domain/entities/share-class.entity"
import {
  groupVersions,
  type StoredShareClass,
} from "@open-base/core/governance/shareholder/domain/values/shareholder-register.value"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: classes, target: "shareholder_class" }
const parse = (row: { snapshot_json: string }) =>
  shareClassCommandSchema.parse(JSON.parse(row.snapshot_json))

/** 一度に読む版の数。 */
const PAGE = 500

export class ShareClassRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 種類の最新の版か、一つの種類のすべての版を返す。読んだ識別子と版を監査に残す。 */
  list(query: Readonly<{ id?: string; history: boolean; offset: number; limit: number }>) {
    return readCatalogRevisions<ShareClassCommand>(
      this.c,
      { ...storage, predicate: () => sql`0` },
      query,
    )
  }

  /**
   * すべての種類のすべての版を、種類ごとに版の昇順で読む。異動を確かめ、ある日の名簿を組み立てるための読み取りで、
   * 返す前に読んだ記録を監査に残すのは呼び出し側。
   */
  async readAll(): Promise<Map<string, StoredShareClass[]>> {
    const silent = { ...this.c, disclose: async () => {} }
    const rows: StoredShareClass[] = []
    for (let offset = 0; ; offset += PAGE) {
      const page = await readCatalogRevisions<ShareClassCommand>(
        silent,
        { ...storage, predicate: () => sql`0` },
        { offset, limit: PAGE, history: true },
      )
      rows.push(...page)
      if (page.length < PAGE) return groupVersions(rows)
    }
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, classes, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  save(shareClass: ShareClassEntity, key: string) {
    return saveCatalogRevision(this.c, storage, { command: shareClass.snapshot, key })
  }
}
