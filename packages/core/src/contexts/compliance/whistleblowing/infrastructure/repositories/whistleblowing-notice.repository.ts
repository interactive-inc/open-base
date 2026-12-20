import { sql } from "drizzle-orm"
import { whistleblowingNoticeRevisions as notices } from "@open-base/core/database/schema/compliance/whistleblowing/whistleblowing"
import {
  whistleblowingNoticeSchema,
  type WhistleblowingNotice,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import type { WhistleblowingNoticeEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-notice.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: notices, target: "whistleblowing_notice" }
const parse = (row: { snapshot_json: string }) =>
  whistleblowingNoticeSchema.parse(JSON.parse(row.snapshot_json))

/** 窓口と担当者を周知した記録の版。通報の中身を含まず、Systemの監査に残る。 */
export class WhistleblowingNoticeRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  list(query: Readonly<{ id?: string; history: boolean; offset: number; limit: number }>) {
    return readCatalogRevisions<WhistleblowingNotice>(
      this.c,
      { ...storage, predicate: () => sql`0` },
      query,
    )
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, notices, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      current: current ? { notice: parse(current), revision: current.revision } : null,
    }
  }

  /** 読んだ版が保存の時にも最新であることを、保存と同じバッチで確かめる文。 */
  requireRevision(id: string, revision: number) {
    return batchGuard(
      this.c.db,
      sql`coalesce((SELECT max(${notices.revision}) FROM ${notices}
        WHERE ${notices.recordId} = ${id}), 0) = ${revision}`,
    )
  }

  save(
    notice: WhistleblowingNoticeEntity,
    key: string,
    references: readonly D1PreparedStatement[],
  ) {
    return saveCatalogRevision(this.c, storage, { command: notice.snapshot, key, references })
  }
}
