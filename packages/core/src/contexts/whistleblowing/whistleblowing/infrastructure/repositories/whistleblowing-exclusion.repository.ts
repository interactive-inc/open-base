import { z } from "zod"
import { UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { whistleblowingExclusionRevisions as exclusions } from "@open-base/core/database/schema/whistleblowing/whistleblowing"
import { WhistleblowingExclusionEntity } from "@open-base/core/whistleblowing/whistleblowing/domain/entities/whistleblowing-exclusion.entity"
import type { WhistleblowingHandler } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-handler.value"
import { WhistleblowingExclusionValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-exclusion.value"
import type { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"
import { WhistleblowingAccessEventRepository } from "@open-base/core/whistleblowing/whistleblowing/infrastructure/repositories/whistleblowing-access-event.repository"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { WhistleblowingExclusionReadAdapter } from "@open-base/core/whistleblowing/whistleblowing/infrastructure/adapters/whistleblowing-exclusion-read.adapter"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const text = (max: number) => z.string().trim().min(1).max(max)

/** 担当者と、暗号化した項目を読み書きする鍵。 */
type Access = WhistleblowingHandler & Readonly<{ contents: JsonSealer }>

/** 保存する除外の版。暗号化した項目を開いた後の形。 */
const exclusionRecordSchema = z.strictObject({
  id,
  expected_revision: revision,
  report_id: id,
  employee_id: z.string().regex(/^\S{1,128}$/),
  basis: z.enum(["self_declared", "recorded"]),
  status: z.enum(["excluded", "lifted"]),
  reason: text(1000),
})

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
  constructor(private readonly c: Context) {}

  /** 保存した版を開いて読む。開けなければ失敗を返し、平文を返さない。 */
  private async open(row: Readonly<{ revision: number; snapshot_json: string }>, access: Access) {
    const stored = JSON.parse(row.snapshot_json) as { id?: unknown }

    if (typeof stored.id !== "string") {
      return new UnavailableError("whistleblowing_content_unavailable")
    }

    const opened = await access.contents.openRecord(stored, bindingOf(stored.id, row.revision))

    if (opened instanceof Error) {
      return new UnavailableError("whistleblowing_content_unavailable", undefined, {
        cause: opened,
      })
    }

    const parsed = exclusionRecordSchema.safeParse(opened)

    return parsed.success
      ? parsed.data
      : new UnavailableError("whistleblowing_content_unavailable", undefined, {
          cause: parsed.error,
        })
  }

  /** 同じ冪等キーで記録した版と、記録の最新の版を一度に読む。開けない版があれば失敗を返す。 */
  async load(id: string, key: string, access: Access) {
    const loaded = await this.c.var.revisions.load(exclusions, {
      id,
      key,
      compare: "latest",
    })

    const replayed = loaded.replay ? await this.open(loaded.replay, access) : null

    if (replayed instanceof Error) {
      return replayed
    }

    const latest = loaded.current ? await this.open(loaded.current, access) : null

    if (latest instanceof Error) {
      return latest
    }

    return {
      replay: replayed && this.restore(replayed),
      current: latest && this.restore(latest),
    }
  }

  /** 同じ通報で同じ従業員を外したまま取り消していない記録があるか。 */
  async hasOpen(reportId: string, employeeId: string) {
    const result = (
      await this.c.env.DB.batch<{ open: number }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT 1 AS open WHERE ${reportId} IN (${WhistleblowingExclusionReadAdapter.excludedReportIds(employeeId)})`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results.length ?? 0) > 0
  }

  /** 読んだ版が保存の時にも最新であることを確かめる文。 */
  requireRevision(id: string, revision: number) {
    return batchGuard(
      this.c.env.DB,
      sql`coalesce((SELECT max(${exclusions.revision}) FROM ${exclusions}
        WHERE ${exclusions.recordId} = ${id}), 0) = ${revision}`,
    )
  }

  /**
   * 読んだ版が最新のままであることを確かめて版を足し、同じバッチで通報の監査に、外した記録と外した従業員の
   * 識別子を残す。理由を暗号化できなければ書かずに `whistleblowing_content_unavailable` を返す。
   */
  async save(exclusion: WhistleblowingExclusionEntity, key: string, access: Access) {
    const stored = await access.contents.sealRecord(
      this.toRecord(exclusion),
      PLAIN,
      bindingOf(exclusion.id, exclusion.revision),
    )

    if (stored instanceof Error) {
      return new UnavailableError("whistleblowing_content_unavailable", undefined, {
        cause: stored,
      })
    }

    const expected = JSON.stringify(this.toRecord(exclusion))

    return this.c.var.revisions
      .forActor({
        ...this.c.var.revisions.access,
        audit: () => [
          new WhistleblowingAccessEventRepository(this.c).prepareAccess({
            action: exclusion.status === "excluded" ? "excluded" : "exclusion_lifted",
            occurredOn: access.today,
            reportId: exclusion.reportId,
            records: [
              { type: "exclusion", id: exclusion.id, revision: exclusion.revision },
              { type: "employee", id: exclusion.employeeId, revision: 0 },
            ],
          }),
        ],
      })
      .save(
        { table: exclusions, target: "whistleblowing_exclusion" },
        {
          command: stored as { id: string; expected_revision: number },
          key,
          references: [this.requireRevision(exclusion.id, exclusion.baseRevision)],
          same: async (prior) => {
            const opened = await this.open(prior, access)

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
  async list(reportId: string, access: Access) {
    const result = (
      await this.c.env.DB.batch<{
        record_id: string
        revision: number
        actor_account_id: string
        recorded_at: string
        snapshot_json: string
      }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT record_id, revision, actor_account_id, recorded_at, snapshot_json FROM ${exclusions}
          WHERE json_extract(snapshot_json, '$.report_id') = ${reportId}
          ORDER BY record_id, revision DESC`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const rows = result?.results ?? []
    const opened = await Promise.all(rows.map((row) => this.open(row, access)))
    const failed = opened.find((value) => value instanceof Error)

    if (failed) {
      return failed
    }

    await this.c.env.DB.batch([
      ...this.c.var.revisions.access.guards,
      new WhistleblowingAccessEventRepository(this.c).prepareAccess({
        action: "exclusions_listed",
        occurredOn: access.today,
        reportId,
        records: rows.map((row) => ({
          type: "exclusion" as const,
          id: row.record_id,
          revision: row.revision,
        })),
      }),
    ])

    return rows.flatMap((row, index) => {
      const metadata = omitKeys(row, ["snapshot_json"])

      const value = opened[index]

      if (value === undefined || value instanceof Error) {
        return []
      }

      const snapshot = omitKeys(value, ["expected_revision"])

      return [{ ...snapshot, ...metadata }]
    })
  }

  private restore(record: z.infer<typeof exclusionRecordSchema>) {
    return WhistleblowingExclusionEntity.from(new WhistleblowingExclusionValue(record))
  }

  private toRecord(entity: WhistleblowingExclusionEntity) {
    return {
      id: entity.id,
      expected_revision: entity.baseRevision,
      report_id: entity.reportId,
      employee_id: entity.employeeId,
      basis: entity.basis,
      status: entity.status,
      reason: entity.reason,
    }
  }
}
