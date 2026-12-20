import type {
  AttachmentScan,
  AttachmentScanState,
} from "@open-base/core/system/attachment/domain/definitions/attachments/attachment-scan.definition"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import { AttachmentScanPolicy } from "@open-base/core/system/attachment/domain/policies/attachment-scan.policy"
import {
  type SystemAttachmentScanRow,
  systemAttachmentScans,
} from "@open-base/core/database/schema/system/attachment/system-attachment"
import type { SystemDatabaseContext } from "@open-base/core/lib/database/execution-context"
import { and, eq, inArray } from "drizzle-orm"

type Context = SystemDatabaseContext

/** 添付ごとの内容の検査の状態。行は添付の予約の時に trigger が pending で作る。 */
export class AttachmentScanAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  private static toScan(row: SystemAttachmentScanRow): AttachmentScan | SystemAttachmentError {
    if (!AttachmentScanPolicy.isState(row.state))
      return new SystemAttachmentError(
        "unexpected",
        "attachment_scan_unreadable",
        "添付の検査の状態を読めません",
      )
    return {
      attachmentId: row.attachmentId,
      state: row.state,
      revision: row.revision,
      reasonCode: row.reasonCode,
      updatedAt: row.updatedAt,
    }
  }

  async find(attachmentId: string): Promise<AttachmentScan | null | SystemAttachmentError> {
    try {
      const rows = await this.c.var.database
        .select()
        .from(systemAttachmentScans)
        .where(eq(systemAttachmentScans.attachmentId, attachmentId))
        .limit(1)
      const row = rows.at(0)
      return row === undefined ? null : AttachmentScanAdapter.toScan(row)
    } catch (cause) {
      return new SystemAttachmentError(
        "unexpected",
        "attachment_scan_read_failed",
        "添付の検査の状態を取得できません",
        { cause },
      )
    }
  }

  async findMany(
    attachmentIds: ReadonlyArray<string>,
  ): Promise<ReadonlyArray<AttachmentScan> | SystemAttachmentError> {
    if (attachmentIds.length === 0) return []
    try {
      const rows = await this.c.var.database
        .select()
        .from(systemAttachmentScans)
        .where(inArray(systemAttachmentScans.attachmentId, [...attachmentIds]))
      const scans: AttachmentScan[] = []
      for (const row of rows) {
        const scan = AttachmentScanAdapter.toScan(row)
        if (scan instanceof Error) return scan
        scans.push(scan)
      }
      return scans
    } catch (cause) {
      return new SystemAttachmentError(
        "unexpected",
        "attachment_scan_read_failed",
        "添付の検査の状態を取得できません",
        { cause },
      )
    }
  }

  /** 読んだ版から一つだけ進める。別の更新が先に進めていれば競合として返す。 */
  async transition(
    from: AttachmentScan,
    to: AttachmentScanState,
    reasonCode: string | null,
    at: Date,
  ): Promise<AttachmentScan | SystemAttachmentError> {
    if (!AttachmentScanPolicy.canTransition(from.state, to))
      return new SystemAttachmentError(
        "validation",
        "attachment_scan_transition_invalid",
        `添付の検査の状態を ${from.state} から ${to} へ変えられません`,
      )
    const updatedAt = at.getTime() < from.updatedAt.getTime() ? from.updatedAt : at
    try {
      const rows = await this.c.var.database
        .update(systemAttachmentScans)
        .set({
          state: to,
          revision: from.revision + 1,
          reasonCode: to === "pending" ? null : reasonCode,
          updatedAt,
        })
        .where(
          and(
            eq(systemAttachmentScans.attachmentId, from.attachmentId),
            eq(systemAttachmentScans.revision, from.revision),
            eq(systemAttachmentScans.state, from.state),
          ),
        )
        .returning()
      const row = rows.at(0)
      if (row === undefined)
        return new SystemAttachmentError(
          "unexpected",
          "attachment_scan_conflict",
          "添付の検査の状態が先に変わりました",
        )
      return AttachmentScanAdapter.toScan(row)
    } catch (cause) {
      return new SystemAttachmentError(
        "unexpected",
        "attachment_scan_update_failed",
        "添付の検査の状態を更新できません",
        { cause },
      )
    }
  }
}
