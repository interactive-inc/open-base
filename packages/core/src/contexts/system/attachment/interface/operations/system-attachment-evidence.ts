import { SystemAttachmentEvidenceRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachments/system-attachment-evidence.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  type AttachmentEvidence,
  attachmentEvidenceSchema,
} from "@open-base/core/system/attachment/lib/attachments/attachment-evidence"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import type { AttachmentScanState } from "@open-base/core/system/attachment/lib/attachments/attachment-scan"
import { AttachmentScanPolicy } from "@open-base/core/system/attachment/domain/services/attachment-scan.service"
import { z } from "zod"

const attachmentScanPolicy = new AttachmentScanPolicy()

type Input = Readonly<{
  attachmentIds: ReadonlyArray<string>
  ownerAccountId: string
  linkedAttachmentIds: ReadonlySet<string>
  expected?: ReadonlyArray<AttachmentEvidence>
  at: Date
}>
/**
 * 添付の所有者・内容・状態を固定し、業務と同時に紐付けるstatementを用意する。
 * 内容の検査が clean か unscanned の添付だけを受け付け、どちらだったかを `scans` で返す。
 */
export class SystemAttachmentEvidence {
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
    const repository = new SystemAttachmentEvidenceRepository(this.c)
    const ids = z.array(z.string().min(1).max(64)).max(10).safeParse(input.attachmentIds)

    if (
      !ids.success ||
      new Set(ids.data).size !== ids.data.length ||
      !Number.isSafeInteger(input.at.getTime())
    ) {
      return new SystemAttachmentError(
        "validation",
        "attachment_selection_invalid",
        "添付の指定が不正です",
      )
    }

    const evidence: AttachmentEvidence[] = []
    const scans: Array<Readonly<{ id: string; state: AttachmentScanState }>> = []
    const guards: D1PreparedStatement[] = []
    const effects: D1PreparedStatement[] = []

    try {
      for (const id of [...ids.data].sort()) {
        const row = await repository.find(id)

        if (row === null) {
          return new SystemAttachmentError(
            "not_found",
            "attachment_not_found",
            "添付が見つかりません",
          )
        }

        if (!row.success) {
          return new SystemAttachmentError(
            "validation",
            "attachment_unavailable",
            "添付を確認できません",
          )
        }

        const attachment = row.data
        const status = input.linkedAttachmentIds.has(id) ? "linked" : "pending"

        if (attachment.ownerAccountId !== input.ownerAccountId) {
          return new SystemAttachmentError(
            "validation",
            "attachment_not_owned",
            "他人の添付は紐付けできません",
          )
        }

        if (
          attachment.status !== status ||
          attachment.createdAt > input.at.getTime() ||
          (attachment.linkedAt !== null && attachment.linkedAt > input.at.getTime())
        ) {
          return new SystemAttachmentError(
            "validation",
            "attachment_changed",
            "添付の状態を確認できません",
          )
        }

        if (attachment.scan === null || !attachmentScanPolicy.isState(attachment.scan)) {
          return new SystemAttachmentError(
            "validation",
            "attachment_scan_pending",
            "添付の内容の検査が終わっていません",
          )
        }

        if (!attachmentScanPolicy.isAccepted(attachment.scan)) {
          return new SystemAttachmentError(
            "validation",
            `attachment_scan_${attachment.scan}`,
            attachment.scan === "infected"
              ? "添付の内容の検査で有害と判定されました"
              : attachment.scan === "failed"
                ? "添付の内容を検査できませんでした"
                : "添付の内容の検査が終わっていません",
          )
        }

        scans.push({ id, state: attachment.scan })

        const snapshot = attachmentEvidenceSchema.parse({
          id,
          sha256: attachment.sha256,
          fileName: attachment.fileName,
          contentType: attachment.contentType,
          byteSize: attachment.byteSize,
        })

        evidence.push(snapshot)
        guards.push(repository.guard(attachment))

        if (status === "pending") {
          effects.push(...repository.link(id, input.at))
        }
      }

      if (input.expected !== undefined) {
        const expected = z.array(attachmentEvidenceSchema).max(10).safeParse(input.expected)

        if (
          !expected.success ||
          JSON.stringify(
            [...expected.data].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
          ) !== JSON.stringify(evidence)
        ) {
          return new SystemAttachmentError(
            "validation",
            "attachment_evidence_changed",
            "確認した添付内容が変わっています",
          )
        }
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
