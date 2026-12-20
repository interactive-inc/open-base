import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"
import {
  attachmentEvidenceSchema,
  type AttachmentEvidence,
} from "@open-base/core/system/attachment/domain/definitions/attachments/attachment-evidence.definition"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import type { AttachmentScanState } from "@open-base/core/system/attachment/domain/definitions/attachments/attachment-scan.definition"
import { AttachmentScanPolicy } from "@open-base/core/system/attachment/domain/policies/attachment-scan.policy"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import { z } from "zod"

type Context = SystemD1Context
type Input = Readonly<{
  attachmentIds: ReadonlyArray<string>
  ownerAccountId: string
  linkedAttachmentIds: ReadonlySet<string>
  expected?: ReadonlyArray<AttachmentEvidence>
  at: Date
}>
const rowSchema = attachmentEvidenceSchema.extend({
  ownerAccountId: z.string(),
  objectKey: z.string(),
  status: z.enum(["pending", "linked"]),
  wrappedDek: z.string(),
  wrappedDekIv: z.string(),
  contentIv: z.string(),
  kekVersion: z.number().int().positive(),
  createdAt: z.number().int(),
  linkedAt: z.number().int().nullable(),
  scan: z.string().nullable(),
})

/**
 * 添付の所有者・内容・状態を固定し、業務と同時に紐付けるstatementを用意する。
 * 内容の検査が clean か unscanned の添付だけを受け付け、どちらだったかを `scans` で返す。
 */
export class PrepareAttachmentEvidenceAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(input: Input): Promise<
    | Readonly<{
        evidence: ReadonlyArray<AttachmentEvidence>
        scans: ReadonlyArray<Readonly<{ id: string; state: AttachmentScanState }>>
        guards: ReadonlyArray<D1PreparedStatement>
        effects: ReadonlyArray<D1PreparedStatement>
      }>
    | SystemAttachmentError
  > {
    const ids = z.array(z.string().min(1).max(64)).max(10).safeParse(input.attachmentIds)
    if (
      !ids.success ||
      new Set(ids.data).size !== ids.data.length ||
      !Number.isSafeInteger(input.at.getTime())
    )
      return new SystemAttachmentError(
        "validation",
        "attachment_selection_invalid",
        "添付の指定が不正です",
      )
    const evidence: AttachmentEvidence[] = []
    const scans: Array<Readonly<{ id: string; state: AttachmentScanState }>> = []
    const guards: D1PreparedStatement[] = []
    const effects: D1PreparedStatement[] = []
    try {
      for (const id of [...ids.data].sort()) {
        const stored = await toD1Statement(
          this.c.env.DB,
          sql`SELECT id, owner_account_id AS ownerAccountId,
          object_key AS objectKey, status, plaintext_sha256 AS sha256, file_name AS fileName,
          content_type AS contentType, byte_size AS byteSize, wrapped_dek AS wrappedDek,
          wrapped_dek_iv AS wrappedDekIv, content_iv AS contentIv, kek_version AS kekVersion,
          created_at AS createdAt, linked_at AS linkedAt,
          (SELECT state FROM system_attachment_scans WHERE attachment_id = system_attachments.id) AS scan
          FROM system_attachments WHERE id = ${id}`,
        ).first()
        if (stored === null)
          return new SystemAttachmentError(
            "not_found",
            "attachment_not_found",
            "添付が見つかりません",
          )
        const row = rowSchema.safeParse(stored)
        if (!row.success)
          return new SystemAttachmentError(
            "validation",
            "attachment_unavailable",
            "添付を確認できません",
          )
        const attachment = row.data
        const status = input.linkedAttachmentIds.has(id) ? "linked" : "pending"
        if (attachment.ownerAccountId !== input.ownerAccountId)
          return new SystemAttachmentError(
            "validation",
            "attachment_not_owned",
            "他人の添付は紐付けできません",
          )
        if (
          attachment.status !== status ||
          attachment.createdAt > input.at.getTime() ||
          (attachment.linkedAt !== null && attachment.linkedAt > input.at.getTime())
        )
          return new SystemAttachmentError(
            "validation",
            "attachment_changed",
            "添付の状態を確認できません",
          )
        if (attachment.scan === null || !AttachmentScanPolicy.isState(attachment.scan))
          return new SystemAttachmentError(
            "validation",
            "attachment_scan_pending",
            "添付の内容の検査が終わっていません",
          )
        if (!AttachmentScanPolicy.isAccepted(attachment.scan))
          return new SystemAttachmentError(
            "validation",
            `attachment_scan_${attachment.scan}`,
            attachment.scan === "infected"
              ? "添付の内容の検査で有害と判定されました"
              : attachment.scan === "failed"
                ? "添付の内容を検査できませんでした"
                : "添付の内容の検査が終わっていません",
          )
        scans.push({ id, state: attachment.scan })
        const snapshot = attachmentEvidenceSchema.parse({
          id,
          sha256: attachment.sha256,
          fileName: attachment.fileName,
          contentType: attachment.contentType,
          byteSize: attachment.byteSize,
        })
        evidence.push(snapshot)
        guards.push(
          toD1Statement(
            this.c.env.DB,
            sql`SELECT CASE WHEN EXISTS (
          SELECT 1 FROM system_attachments WHERE id = ${id} AND owner_account_id = ${attachment.ownerAccountId} AND status = ${status}
            AND plaintext_sha256 = ${snapshot.sha256} AND file_name = ${snapshot.fileName} AND content_type = ${snapshot.contentType} AND byte_size = ${snapshot.byteSize}
            AND object_key = ${attachment.objectKey} AND wrapped_dek = ${attachment.wrappedDek} AND wrapped_dek_iv = ${attachment.wrappedDekIv} AND content_iv = ${attachment.contentIv}
            AND kek_version = ${attachment.kekVersion} AND created_at = ${attachment.createdAt} AND linked_at IS ${attachment.linkedAt} AND erased_at IS NULL
            AND EXISTS (SELECT 1 FROM system_attachment_scans scan WHERE scan.attachment_id = system_attachments.id
              AND scan.state IN ('clean', 'unscanned'))
          ) THEN 1 ELSE abs(-9223372036854775808) END`,
          ),
        )
        if (status === "pending")
          effects.push(
            toD1Statement(
              this.c.env.DB,
              sql`UPDATE system_attachments SET status = 'linked', linked_at = ${input.at.getTime()} WHERE id = ${id} AND status = 'pending'`,
            ),
            abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
          )
      }
      if (input.expected !== undefined) {
        const expected = z.array(attachmentEvidenceSchema).max(10).safeParse(input.expected)
        if (
          !expected.success ||
          JSON.stringify(
            [...expected.data].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
          ) !== JSON.stringify(evidence)
        )
          return new SystemAttachmentError(
            "validation",
            "attachment_evidence_changed",
            "確認した添付内容が変わっています",
          )
      }
      return { evidence, scans, guards, effects }
    } catch (cause) {
      return new SystemAttachmentError(
        "unexpected",
        "attachment_evidence_unavailable",
        "添付の状態を取得できません",
        { cause },
      )
    }
  }
}
