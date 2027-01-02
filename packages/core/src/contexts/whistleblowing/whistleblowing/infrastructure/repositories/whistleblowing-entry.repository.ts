import { z } from "zod"
import { UnavailableError } from "@open-base/core/lib/errors"
import type { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { whistleblowingEntries as entries } from "@open-base/core/database/schema/whistleblowing/whistleblowing"
import { WhistleblowingEntryEntity } from "@open-base/core/whistleblowing/whistleblowing/domain/entities/whistleblowing-entry.entity"
import type { WhistleblowingHandler } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-handler.value"
import { WhistleblowingEntryValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-entry.value"
import { WhistleblowingAccessEventRepository } from "@open-base/core/whistleblowing/whistleblowing/infrastructure/repositories/whistleblowing-access-event.repository"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const id = z.uuid().lowercase()
const date = z.iso.date()
/** 前後の空白を含めて受け取ったまま残す文字列。空白だけの値は受け付けない。 */
const asGiven = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0, "blank")

/** 担当者と、暗号化した項目を読み書きする鍵。 */
type Access = WhistleblowingHandler & Readonly<{ contents: JsonSealer }>

/** 保存する担当者の記録。暗号化した項目を開いた後の形。 */
const entryRecordSchema = z.strictObject({
  id,
  expected_revision: z.literal(0),
  report_id: id,
  kind: z.enum(["investigation", "corrective_measure", "reporter_notice"]),
  occurred_on: date,
  body: asGiven(10000),
  corrects_id: id.nullable(),
})

type EntryRecord = z.infer<typeof entryRecordSchema>

/** 平文で残す項目。通報者への通知の選び出し、訂正の結び付け、集計に使う。本文は暗号化する。 */
const PLAIN = ["id", "expected_revision", "report_id", "kind", "occurred_on", "corrects_id"]

/** 記録の暗号文を結び付ける行。記録は版を一つだけ持つ。 */
const bindingOf = (id: string) => ({ table: "whistleblowing_entries", id, revision: 1 })

/** 担当者の記録。調査の経過、是正の措置、通報者への通知を追記だけで残す。本文は暗号化して持つ。 */
export class WhistleblowingEntryRepository {
  constructor(private readonly c: Context) {}

  /** 保存した記録を開いて読む。開けなければ失敗を返し、平文を返さない。 */
  static async openEntry(
    contents: JsonSealer,
    row: Readonly<{ record_id: string; snapshot_json: string }>,
  ): Promise<EntryRecord | Error> {
    const opened = await contents.openRecord(
      JSON.parse(row.snapshot_json),
      bindingOf(row.record_id),
    )

    if (opened instanceof Error) {
      return opened
    }

    const parsed = entryRecordSchema.safeParse(opened)

    return parsed.success ? parsed.data : new Error("whistleblowing_entry_invalid")
  }

  private async open(row: Readonly<{ snapshot_json: string }>, id: string, access: Access) {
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
  async load(id: string, key: string, access: Access) {
    const loaded = await this.c.var.revisions.load(entries, {
      id,
      key,
      compare: "first",
    })

    const replayed = loaded.replay
      ? await this.open(loaded.replay, JSON.parse(loaded.replay.snapshot_json).id, access)
      : null

    if (replayed instanceof Error) {
      return replayed
    }

    const existing = loaded.current ? await this.open(loaded.current, id, access) : null

    if (existing instanceof Error) {
      return existing
    }

    return {
      replay: replayed && this.restore(replayed),
      existing: existing && this.restore(existing),
    }
  }

  /** 訂正する記録と、その記録をすでに訂正した記録があるかを一度に読む。開けなければ失敗を返す。 */
  async readCorrected(
    id: string,
    access: Access,
  ): Promise<
    | {
        corrected: WhistleblowingEntryEntity | undefined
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
      ...this.c.var.revisions.access.guards,
    ])

    const target = batch2[0]
    const corrections = batch2[1]
    const row = target?.results[0]
    const corrected = row ? await this.open(row, id, access) : undefined

    if (corrected instanceof Error) {
      return corrected
    }

    return {
      corrected: corrected && this.restore(corrected),
      alreadyCorrected: (corrections?.results.length ?? 0) > 0,
    }
  }

  /**
   * 記録を足し、同じバッチで通報の監査に識別子を残す。本文を暗号化できなければ書かずに
   * `whistleblowing_content_unavailable` を返す。
   */
  async save(entry: WhistleblowingEntryEntity, key: string, access: Access) {
    const stored = await access.contents.sealRecord(
      this.toRecord(entry),
      PLAIN,
      bindingOf(entry.id),
    )

    if (stored instanceof Error) {
      return new UnavailableError("whistleblowing_content_unavailable", undefined, {
        cause: stored,
      })
    }

    const expected = JSON.stringify(this.toRecord(entry))

    return this.c.var.revisions
      .forActor({
        ...this.c.var.revisions.access,
        audit: () => [
          new WhistleblowingAccessEventRepository(this.c).prepareAccess({
            action: "entry_appended",
            occurredOn: access.today,
            reportId: entry.reportId,
            records: [{ type: "entry", id: entry.id, revision: 1 }],
          }),
        ],
      })
      .save(
        { table: entries, target: "whistleblowing_entry" },
        {
          command: stored as { id: string; expected_revision: number },
          key,
          same: async (prior) => {
            const opened = await WhistleblowingEntryRepository.openEntry(access.contents, prior)

            return !(opened instanceof Error) && JSON.stringify(opened) === expected
          },
        },
      )
  }

  private restore(record: EntryRecord) {
    return WhistleblowingEntryEntity.from(new WhistleblowingEntryValue(record))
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
