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
import type { WhistleblowingContentContext } from "@open-base/core/compliance/whistleblowing/interface/ports/whistleblowing-content-sealer"
import { contentUnavailable } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"
import { openRecord, sealRecord } from "@open-base/core/lib/crypto/json-sealer"

/** 平文で残す項目。外された通報を除く問い合わせと、取り消しの確かめに使う。理由は暗号化する。 */
const PLAIN = ["id", "expected_revision", "report_id", "employee_id", "basis", "status"]

/** 除外の版の暗号文を結び付ける行。 */
const bindingOf = (id: string, revision: number) => ({
  table: "whistleblowing_exclusion_revisions",
  id,
  revision,
})

/**
 * 通報ごとに担当者を外す記録。担当者の文脈で読み書きし、読み書きは通報の監査に、外した記録と外した従業員の識別子
 * だけで残す。外した理由は監査に残さない。
 */
export class WhistleblowingExclusionRepository {
  constructor(private readonly c: WhistleblowingHandlerContext & WhistleblowingContentContext) {}

  /** 保存した版を開いて読む。開けなければ失敗を返し、平文を返さない。 */
  private async open(row: Readonly<{ revision: number; snapshot_json: string }>) {
    const stored = JSON.parse(row.snapshot_json) as { id?: unknown }
    if (typeof stored.id !== "string") return contentUnavailable()
    const opened = await openRecord(this.c.contents, stored, bindingOf(stored.id, row.revision))
    if (opened instanceof Error) return contentUnavailable(opened)
    const parsed = whistleblowingExclusionSchema.safeParse(opened)
    return parsed.success ? parsed.data : contentUnavailable(parsed.error)
  }

  /** 同じ冪等キーで記録した版と、記録の最新の版を一度に読む。開けない版があれば失敗を返す。 */
  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(
      catalogContextOf(this.c, []),
      exclusions,
      { id, key, compare: "latest" },
    )
    const replayed = replay ? await this.open(replay) : null
    if (replayed instanceof Error) return replayed
    const latest = current ? await this.open(current) : null
    if (latest instanceof Error) return latest
    return {
      replay: replay && replayed ? { snapshot: replayed, revision: replay.revision } : null,
      current: current && latest ? { snapshot: latest, revision: current.revision } : null,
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

  /**
   * 版を足し、同じバッチで通報の監査に、外した記録と外した従業員の識別子を残す。理由を暗号化できなければ書かずに
   * `whistleblowing_content_unavailable` を返す。
   */
  async save(
    exclusion: WhistleblowingExclusionEntity,
    key: string,
    references: readonly D1PreparedStatement[],
  ) {
    const { id, report_id: reportId, employee_id: employeeId, status } = exclusion.snapshot
    const revision = exclusion.snapshot.expected_revision + 1
    const stored = await sealRecord(
      this.c.contents,
      exclusion.snapshot,
      PLAIN,
      bindingOf(id, revision),
    )
    if (stored instanceof Error) return "whistleblowing_content_unavailable" as const
    const expected = JSON.stringify(exclusion.snapshot)
    return saveCatalogRevision(
      catalogContextOf(this.c, [
        this.c.record(status === "excluded" ? "excluded" : "exclusion_lifted", reportId, [
          { type: "exclusion", id, revision },
          { type: "employee", id: employeeId, revision: 0 },
        ]),
      ]),
      { table: exclusions, target: "whistleblowing_exclusion" },
      {
        command: stored as { id: string; expected_revision: number },
        key,
        references,
        same: async (prior) => {
          const opened = await this.open(prior)
          return !(opened instanceof Error) && JSON.stringify(opened) === expected
        },
      },
    )
  }

  /**
   * 通報の除外の記録をすべての版で返す。担当者が受け持つ種類の通報に限ることは、合成側が通報の状態を読んで確かめる。
   * 返す前に、読んだ記録の識別子と版を通報の監査に残し、残せなければ返さない。開けない版があれば、監査に残さず
   * 失敗を返す。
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
    const opened = await Promise.all(rows.map((row) => this.open(row)))
    const failed = opened.find((value) => value instanceof Error)
    if (failed) return failed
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
    return rows.flatMap(({ snapshot_json: _, ...metadata }, index) => {
      const value = opened[index]
      if (value === undefined || value instanceof Error) return []
      const { expected_revision: __, ...snapshot }: WhistleblowingExclusion = value
      return [{ ...snapshot, ...metadata }]
    })
  }
}
