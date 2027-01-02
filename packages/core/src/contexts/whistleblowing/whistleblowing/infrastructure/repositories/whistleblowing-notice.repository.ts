import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationError } from "@open-base/core/lib/errors"
import { SystemAttachmentLinks } from "@open-base/core/attachment/attachment/interface/operations/system-attachment-links"
import { sql } from "drizzle-orm"
import { whistleblowingNoticeRevisions as notices } from "@open-base/core/database/schema/whistleblowing/whistleblowing"
import { WhistleblowingNoticeValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-notice.value"
import { WhistleblowingNoticeEntity } from "@open-base/core/whistleblowing/whistleblowing/domain/entities/whistleblowing-notice.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

const storage = { table: notices, target: "whistleblowing_notice" }

/** 保存した周知の記録の版の形。値の範囲は読み戻すときに値の側で確かめる。 */
const noticeRecordSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  informed_on: z.string(),
  method: z.enum(["posting", "email", "meeting", "training", "regulation", "other"]),
  audience: z.string(),
  summary: z.string(),
  content: z
    .discriminatedUnion("type", [
      z.strictObject({
        type: z.literal("attachment"),
        attachment_id: z.string(),
        sha256: z.string(),
      }),
      z.strictObject({ type: z.literal("text_hash"), sha256: z.string() }),
    ])
    .nullable(),
  status: z.enum(["recorded", "voided"]),
  reason: z.string().nullable(),
})

/** 窓口と担当者を周知した記録の版。通報の中身を含まず、Systemの監査に残る。 */
export class WhistleblowingNoticeRepository {
  constructor(private readonly c: Context) {}

  list(query: Readonly<{ id?: string; history: boolean; offset: number; limit: number }>) {
    return this.c.var.revisions.read<z.infer<typeof noticeRecordSchema>>(
      { ...storage, predicate: () => sql`0` },
      query,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(notices, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay.snapshot_json) : null,
      current: loaded.current ? this.restore(loaded.current.snapshot_json) : null,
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

  /** 読んだ版が最新のままであることを保存と同じバッチで確かめ、前の版に無い原本の添付も同じバッチで紐付ける。 */
  async save(notice: WhistleblowingNoticeEntity, key: string) {
    const previous = await this.c.var.revisions.snapshot(
      notices,
      { id: notice.id, revision: notice.baseRevision },
      (stored) => this.restore(JSON.stringify(stored)),
    )

    const links = await new SystemAttachmentLinks(this.c).prepare({
      attachments: [notice.content].filter((content) => content?.type === "attachment"),
      kept: [previous?.content].filter((content) => content?.type === "attachment"),
    })

    if (links instanceof ApplicationError) {
      return links
    }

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
      references: [this.requireRevision(notice.id, notice.baseRevision), ...links],
    })
  }

  /** 保存した版を読み戻す。 */
  private restore(snapshotJson: string) {
    return WhistleblowingNoticeEntity.from(
      new WhistleblowingNoticeValue(noticeRecordSchema.parse(JSON.parse(snapshotJson))),
    )
  }
}
