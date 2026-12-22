import { UnavailableError } from "@open-base/core/lib/errors"
import {
  WhistleblowingEntryValue,
  type WhistleblowingEntry,
} from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-entry.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { whistleblowingEntries as entries } from "@open-base/core/database/schema/compliance/whistleblowing/whistleblowing"
import type { WhistleblowingEntryEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-entry.entity"
import type { WhistleblowingReportAccess } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"
import { toWhistleblowingRevisionAccess } from "@open-base/core/compliance/whistleblowing/lib/to-whistleblowing-revision-access"
import type { WhistleblowingContentSealer } from "@open-base/core/compliance/whistleblowing/interface/ports/whistleblowing-content-sealer"
import { openRecord } from "@open-base/core/lib/crypto/open-record"
import { sealRecord } from "@open-base/core/lib/crypto/seal-record"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 平文で残す項目。通報者への通知の選び出し、訂正の結び付け、集計に使う。本文は暗号化する。 */
const PLAIN = ["id", "expected_revision", "report_id", "kind", "occurred_on", "corrects_id"]

/** 記録の暗号文を結び付ける行。記録は版を一つだけ持つ。 */
const bindingOf = (id: string) => ({ table: "whistleblowing_entries", id, revision: 1 })

/** 担当者の記録。調査の経過、是正の措置、通報者への通知を追記だけで残す。本文は暗号化して持つ。 */
export class WhistleblowingEntryRepository {
  constructor(private readonly c: Context) {}

  /** 保存した記録を開いて読む。開けなければ失敗を返し、平文を返さない。 */
  static async openEntry(
    contents: WhistleblowingContentSealer,
    row: Readonly<{ record_id: string; snapshot_json: string }>,
  ): Promise<WhistleblowingEntry | Error> {
    const opened = await openRecord(
      contents,
      JSON.parse(row.snapshot_json),
      bindingOf(row.record_id),
    )

    if (opened instanceof Error) {
      return opened
    }

    const parsed = WhistleblowingEntryValue.schema.safeParse(opened)

    return parsed.success ? parsed.data : new Error("whistleblowing_entry_invalid")
  }

  private async open(
    row: Readonly<{ snapshot_json: string }>,
    id: string,
    access: WhistleblowingReportAccess,
  ) {
    const opened = await WhistleblowingEntryRepository.openEntry(access.contents, {
      record_id: id,
      snapshot_json: row.snapshot_json,
    })

    if (opened instanceof Error) {
      return new UnavailableError("whistleblowing_content_unavailable", undefined, {
        cause: opened,
      })
    }

    return opened
  }

  /** 同じ冪等キーで記録した記録と、同じ識別子の記録を一度に読む。開けない記録があれば失敗を返す。 */
  async load(id: string, key: string, access: WhistleblowingReportAccess) {
    const loaded = await this.c.var.revisions
      .forActor(toWhistleblowingRevisionAccess(access, []))
      .load(entries, {
        id,
        key,
        compare: "first",
      })

    const replay = loaded.replay
    const current = loaded.current

    const replayed = replay
      ? await this.open(replay, JSON.parse(replay.snapshot_json).id, access)
      : null

    if (replayed instanceof Error) {
      return replayed
    }

    const existing = current ? await this.open(current, id, access) : null

    if (existing instanceof Error) {
      return existing
    }

    return {
      replay: replay && replayed ? { snapshot: replayed, revision: replay.revision } : null,
      existing,
    }
  }

  /** 訂正する記録と、その記録をすでに訂正した記録があるかを一度に読む。開けなければ失敗を返す。 */
  async readCorrected(
    id: string,
    access: WhistleblowingReportAccess,
  ): Promise<
    | {
        corrected: WhistleblowingEntry | undefined
        alreadyCorrected: boolean
      }
    | UnavailableError
  > {
    const batch2 = await this.c.env.DB.batch<{ snapshot_json: string }>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT snapshot_json FROM ${entries} WHERE record_id = ${id} LIMIT 1`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT snapshot_json FROM ${entries}
          WHERE json_extract(snapshot_json, '$.corrects_id') = ${id} LIMIT 1`,
      ),
      ...access.guards,
    ])

    const target = batch2[0]
    const corrections = batch2[1]
    const row = target?.results[0]
    const corrected = row ? await this.open(row, id, access) : undefined

    if (corrected instanceof Error) {
      return corrected
    }

    return { corrected, alreadyCorrected: (corrections?.results.length ?? 0) > 0 }
  }

  /**
   * 記録を足し、同じバッチで通報の監査に識別子を残す。本文を暗号化できなければ書かずに
   * `whistleblowing_content_unavailable` を返す。
   */
  async save(
    entry: WhistleblowingEntryEntity,
    key: string,
    references: readonly D1PreparedStatement[],
    access: WhistleblowingReportAccess,
  ) {
    const id = entry.id
    const reportId = entry.reportId
    const stored = await sealRecord(access.contents, this.toRecord(entry), PLAIN, bindingOf(id))

    if (stored instanceof Error) {
      return new UnavailableError("whistleblowing_content_unavailable", undefined, {
        cause: stored,
      })
    }

    const expected = JSON.stringify(this.toRecord(entry))

    return this.c.var.revisions
      .forActor(
        toWhistleblowingRevisionAccess(access, [
          access.record("entry_appended", reportId, [{ type: "entry", id, revision: 1 }]),
        ]),
      )
      .save(
        { table: entries, target: "whistleblowing_entry" },
        {
          command: stored as { id: string; expected_revision: number },
          key,
          references,
          same: async (prior) => {
            const opened = await WhistleblowingEntryRepository.openEntry(access.contents, prior)

            return !(opened instanceof Error) && JSON.stringify(opened) === expected
          },
        },
      )
  }
  private toRecord(entity: WhistleblowingEntryEntity) {
    return {
      id: entity.id,
      expected_revision: 0 as const,
      report_id: entity.reportId,
      kind: entity.kind,
      occurred_on: entity.occurredOn,
      body: entity.body,
      corrects_id: entity.correctsId,
    }
  }
}
