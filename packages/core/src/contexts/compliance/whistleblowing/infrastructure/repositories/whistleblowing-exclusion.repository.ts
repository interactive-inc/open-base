import { sql } from "drizzle-orm"
import { whistleblowingExclusionRevisions as exclusions } from "@open-base/core/database/schema/compliance/whistleblowing/whistleblowing"
import {
  whistleblowingExclusionSchema,
  type WhistleblowingExclusion,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import type { WhistleblowingExclusionEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-exclusion.entity"
import type { WhistleblowingHandlerContext } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-access-event.repository"
import { catalogContextOf } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { excludedReportIds } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-exclusion-read.adapter"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const parse = (row: { snapshot_json: string }) =>
  whistleblowingExclusionSchema.parse(JSON.parse(row.snapshot_json))

/**
 * 通報ごとに担当者を外す記録。担当者の文脈で読み書きし、読み書きは通報の監査に、外した記録と外した従業員の識別子
 * だけで残す。外した理由は監査に残さない。
 */
export class WhistleblowingExclusionRepository {
  constructor(private readonly c: WhistleblowingHandlerContext) {}

  /** 同じ冪等キーで記録した版と、記録の最新の版を一度に読む。 */
  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(
      catalogContextOf(this.c, []),
      exclusions,
      { id, key, compare: "latest" },
    )
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      current: current ? { snapshot: parse(current), revision: current.revision } : null,
    }
  }

  /** 同じ通報で同じ従業員を外したまま取り消していない記録があるか。 */
  async hasOpen(reportId: string, employeeId: string) {
    const [result] = await this.c.db.batch<{ open: number }>([
      toD1Statement(
        this.c.db,
        sql`SELECT 1 AS open WHERE ${reportId} IN (${excludedReportIds(employeeId)})`,
      ),
      ...this.c.guards,
    ])
    return (result?.results.length ?? 0) > 0
  }

  /** 読んだ版が保存の時にも最新であることを確かめる文。 */
  requireRevision(id: string, revision: number) {
    return batchGuard(
      this.c.db,
      sql`coalesce((SELECT max(${exclusions.revision}) FROM ${exclusions}
        WHERE ${exclusions.recordId} = ${id}), 0) = ${revision}`,
    )
  }

  /** 版を足し、同じバッチで通報の監査に、外した記録と外した従業員の識別子を残す。 */
  save(
    exclusion: WhistleblowingExclusionEntity,
    key: string,
    references: readonly D1PreparedStatement[],
  ) {
    const { id, report_id: reportId, employee_id: employeeId, status } = exclusion.snapshot
    const revision = exclusion.snapshot.expected_revision + 1
    return saveCatalogRevision(
      catalogContextOf(this.c, [
        this.c.record(status === "excluded" ? "excluded" : "exclusion_lifted", reportId, [
          { type: "exclusion", id, revision },
          { type: "employee", id: employeeId, revision: 0 },
        ]),
      ]),
      { table: exclusions, target: "whistleblowing_exclusion" },
      { command: exclusion.snapshot, key, references },
    )
  }

  /**
   * 通報の除外の記録をすべての版で返す。担当者が受け持つ種類の通報に限ることは、合成側が通報の状態を読んで確かめる。
   * 返す前に、読んだ記録の識別子と版を通報の監査に残し、残せなければ返さない。
   */
  async list(reportId: string) {
    const [result] = await this.c.db.batch<{
      record_id: string
      revision: number
      actor_account_id: string
      recorded_at: string
      snapshot_json: string
    }>([
      toD1Statement(
        this.c.db,
        sql`SELECT record_id, revision, actor_account_id, recorded_at, snapshot_json FROM ${exclusions}
          WHERE json_extract(snapshot_json, '$.report_id') = ${reportId}
          ORDER BY record_id, revision DESC`,
      ),
      ...this.c.guards,
    ])
    const rows = result?.results ?? []
    await this.c.db.batch([
      ...this.c.guards,
      this.c.record(
        "exclusions_listed",
        reportId,
        rows.map((row) => ({
          type: "exclusion" as const,
          id: row.record_id,
          revision: row.revision,
        })),
      ),
    ])
    return rows.map(({ snapshot_json, ...metadata }) => {
      const { expected_revision: _, ...snapshot }: WhistleblowingExclusion = parse({
        snapshot_json,
      })
      return { ...snapshot, ...metadata }
    })
  }
}
