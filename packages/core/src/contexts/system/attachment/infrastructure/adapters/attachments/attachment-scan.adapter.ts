import type {
  AttachmentContentScanInput,
  SystemAttachmentScanContext,
} from "@open-base/core/system/attachment/interface/ports/attachment-content-scanner"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type {
  AttachmentScan,
  AttachmentScanState,
} from "@open-base/core/system/attachment/lib/attachments/attachment-scan"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import { AttachmentScanPolicy } from "@open-base/core/system/attachment/domain/services/attachment-scan.service"
import {
  type SystemAttachmentScanRow,
  systemAttachmentScans,
} from "@open-base/core/database/schema/system/attachment/system-attachment"
import { and, eq, inArray } from "drizzle-orm"

const attachmentScanPolicy = new AttachmentScanPolicy()

/** 添付ごとの内容の検査の状態。行は添付の予約の時に trigger が pending で作る。 */
export class AttachmentScanAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  private static toScan(row: SystemAttachmentScanRow): AttachmentScan | SystemAttachmentError {
    if (!attachmentScanPolicy.isState(row.state)) {
      return new SystemAttachmentError(
        "unexpected",
        "attachment_scan_unreadable",
        "添付の検査の状態を読めません",
      )
    }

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
    if (attachmentIds.length === 0) {
      return []
    }

    try {
      const rows = await this.c.var.database
        .select()
        .from(systemAttachmentScans)
        .where(inArray(systemAttachmentScans.attachmentId, [...attachmentIds]))

      const scans: AttachmentScan[] = []

      for (const row of rows) {
        const scan = AttachmentScanAdapter.toScan(row)

        if (scan instanceof Error) {
          return scan
        }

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
    if (!attachmentScanPolicy.canTransition(from.state, to)) {
      return new SystemAttachmentError(
        "validation",
        "attachment_scan_transition_invalid",
        `添付の検査の状態を ${from.state} から ${to} へ変えられません`,
      )
    }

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

      if (row === undefined) {
        return new SystemAttachmentError(
          "unexpected",
          "attachment_scan_conflict",
          "添付の検査の状態が先に変わりました",
        )
      }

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

  /**
   * pending の検査を一つ進める。検査器があれば判定を記録し、実行できなければ failed にする。
   * 検査器が無ければ、検査を構成しない明示があるときだけ unscanned にし、無ければ pending のまま返す。
   */
  async record(
    props: Readonly<{
      scan: SystemAttachmentScanContext
      pending: AttachmentScan
      content: AttachmentContentScanInput
      notConfigured: boolean
      at: Date
    }>,
  ): Promise<AttachmentScan | SystemAttachmentError> {
    if (props.pending.state !== "pending") {
      return new SystemAttachmentError(
        "validation",
        "attachment_scan_transition_invalid",
        "検査を待つ添付ではありません",
      )
    }

    const scanner = props.scan.var?.attachmentScanner

    if (scanner === undefined) {
      return props.notConfigured
        ? this.transition(props.pending, "unscanned", null, props.at)
        : props.pending
    }

    const result = await (async () => {
      try {
        return await scanner.scan(props.content)
      } catch (cause) {
        return new Error("attachment scanner threw", { cause })
      }
    })()

    if (result instanceof Error || (result.verdict !== "clean" && result.verdict !== "infected")) {
      return this.transition(props.pending, "failed", "scanner_unavailable", props.at)
    }

    return this.transition(
      props.pending,
      result.verdict,
      attachmentScanPolicy.normalizeReasonCode(result.reasonCode),
      props.at,
    )
  }
}
