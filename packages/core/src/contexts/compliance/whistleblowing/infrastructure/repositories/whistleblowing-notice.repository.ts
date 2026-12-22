import {
  WhistleblowingNoticeValue,
  type WhistleblowingNotice,
} from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-notice.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { whistleblowingNoticeRevisions as notices } from "@open-base/core/database/schema/compliance/whistleblowing/whistleblowing"
import type { WhistleblowingNoticeEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-notice.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

const storage = { table: notices, target: "whistleblowing_notice" }
const parse = (row: { snapshot_json: string }) =>
  WhistleblowingNoticeValue.schema.parse(JSON.parse(row.snapshot_json))

/** 窓口と担当者を周知した記録の版。通報の中身を含まず、Systemの監査に残る。 */
export class WhistleblowingNoticeRepository {
  constructor(private readonly c: Context) {}

  list(query: Readonly<{ id?: string; history: boolean; offset: number; limit: number }>) {
    return this.c.var.revisions.read<WhistleblowingNotice>(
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

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      current: current ? { notice: parse(current), revision: current.revision } : null,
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
