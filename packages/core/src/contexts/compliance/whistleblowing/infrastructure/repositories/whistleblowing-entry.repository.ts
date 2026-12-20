import { sql } from "drizzle-orm"
import { whistleblowingEntries as entries } from "@open-base/core/database/schema/compliance/whistleblowing/whistleblowing"
import {
  whistleblowingEntrySchema,
  type WhistleblowingEntry,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import type { WhistleblowingEntryEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-entry.entity"
import type { WhistleblowingHandlerContext } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-access-event.repository"
import { catalogContextOf } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const parse = (row: { snapshot_json: string }) =>
  whistleblowingEntrySchema.parse(JSON.parse(row.snapshot_json))

/** 担当者の記録。調査の経過、是正の措置、通報者への通知を追記だけで残す。 */
export class WhistleblowingEntryRepository {
  constructor(private readonly c: WhistleblowingHandlerContext) {}

  /** 同じ冪等キーで記録した記録と、同じ識別子の記録を一度に読む。 */
  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(catalogContextOf(this.c, []), entries, {
      id,
      key,
      compare: "first",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      existing: current ? parse(current) : null,
    }
  }

  /** 訂正する記録と、その記録をすでに訂正した記録があるかを一度に読む。 */
  async readCorrected(id: string): Promise<{
    corrected: WhistleblowingEntry | undefined
    alreadyCorrected: boolean
  }> {
    const [target, corrections] = await this.c.db.batch<{ snapshot_json: string }>([
      toD1Statement(
        this.c.db,
        sql`SELECT snapshot_json FROM ${entries} WHERE record_id = ${id} LIMIT 1`,
      ),
      toD1Statement(
        this.c.db,
        sql`SELECT snapshot_json FROM ${entries}
          WHERE json_extract(snapshot_json, '$.corrects_id') = ${id} LIMIT 1`,
      ),
      ...this.c.guards,
    ])
    const row = target?.results[0]
    return {
      corrected: row ? parse(row) : undefined,
      alreadyCorrected: (corrections?.results.length ?? 0) > 0,
    }
  }

  /** 記録を足し、同じバッチで通報の監査に識別子を残す。 */
  save(entry: WhistleblowingEntryEntity, key: string, references: readonly D1PreparedStatement[]) {
    const { id, report_id: reportId } = entry.snapshot
    return saveCatalogRevision(
      catalogContextOf(this.c, [
        this.c.record("entry_appended", reportId, [{ type: "entry", id, revision: 1 }]),
      ]),
      { table: entries, target: "whistleblowing_entry" },
      { command: entry.snapshot, key, references },
    )
  }
}
