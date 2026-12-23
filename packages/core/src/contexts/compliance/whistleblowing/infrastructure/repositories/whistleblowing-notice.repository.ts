import { whistleblowingFieldsRules } from "@open-base/core/compliance/whistleblowing/lib/whistleblowing-fields-rules"
import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { whistleblowingNoticeRevisions as notices } from "@open-base/core/database/schema/compliance/whistleblowing"
import type { WhistleblowingNoticeEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-notice.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

const storage = { table: notices, target: "whistleblowing_notice" }

/** 保存する周知の記録の版。 */
const noticeRecordSchema = z
  .strictObject({
    id: whistleblowingFieldsRules.id,
    expected_revision: whistleblowingFieldsRules.revision,
    informed_on: whistleblowingFieldsRules.date,
    method: z.enum(["posting", "email", "meeting", "training", "regulation", "other"]),
    audience: whistleblowingFieldsRules.text(500),
    summary: whistleblowingFieldsRules.text(3000),
    content: z
      .discriminatedUnion("type", [
        z.strictObject({
          type: z.literal("attachment"),
          attachment_id: whistleblowingFieldsRules.id,
          sha256: whistleblowingFieldsRules.sha256,
        }),
        z.strictObject({ type: z.literal("text_hash"), sha256: whistleblowingFieldsRules.sha256 }),
      ])
      .nullable(),
    status: z.enum(["recorded", "voided"]),
    reason: whistleblowingFieldsRules.text(1000).nullable(),
  })
  .refine((value) => value.expected_revision === 0 || value.reason !== null, {
    message: "reason required",
    path: ["reason"],
  })

type NoticeRecord = z.infer<typeof noticeRecordSchema>

const parse = (row: { snapshot_json: string }) =>
  noticeRecordSchema.parse(JSON.parse(row.snapshot_json))

/** 窓口と担当者を周知した記録の版。通報の中身を含まず、Systemの監査に残る。 */
export class WhistleblowingNoticeRepository {
  constructor(private readonly c: Context) {}

  list(query: Readonly<{ id?: string; history: boolean; offset: number; limit: number }>) {
    return this.c.var.revisions.read<NoticeRecord>({ ...storage, predicate: () => sql`0` }, query)
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(notices, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay
        ? { snapshot: parse(loaded.replay), revision: loaded.replay.revision }
        : null,
      current: loaded.current
        ? { notice: parse(loaded.current), revision: loaded.current.revision }
        : null,
    }
  }

  /** 読んだ版が保存の時にも最新であることを、保存と同じバッチで確かめる文。 */
  requireRevision(id: string, revision: number) {
    return batchGuard(
      this.c.env.DB,
      sql`coalesce((SELECT max(${notices.revision}) FROM ${notices}
        WHERE ${notices.recordId} = ${id}), 0) = ${revision}`,
    )
  }

  /** 読んだ版が最新のままであることを、保存と同じバッチで確かめる。 */
  save(notice: WhistleblowingNoticeEntity, key: string) {
    const command = {
      id: notice.id,
      expected_revision: notice.baseRevision,
      informed_on: notice.informedOn,
      method: notice.method,
      audience: notice.audience,
      summary: notice.summary,
      content: notice.content,
      status: notice.status,
      reason: notice.reason,
    }

    return this.c.var.revisions.save(storage, {
      command,
      key,
      references: [this.requireRevision(notice.id, notice.baseRevision)],
    })
  }
}
