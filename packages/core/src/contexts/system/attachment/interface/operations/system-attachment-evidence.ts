import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { AttachmentRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachment.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import { AttachmentScanStateValue } from "@open-base/core/system/attachment/domain/values/attachment-scan-state.value"
import { z } from "zod"

/** 判断対象に固定する添付の識別情報。暗号鍵と保存先は含めない。 */
const evidenceSchema = z
  .object({
    id: z.string().min(1).max(64),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    fileName: z.string().min(1).max(255),
    contentType: z.string().min(1).max(255),
    byteSize: z.number().int().positive().safe(),
  })
  .strict()

type Evidence = z.output<typeof evidenceSchema>

type Input = Readonly<{
  attachmentIds: ReadonlyArray<string>
  ownerAccountId: string
  linkedAttachmentIds: ReadonlySet<string>
  expected?: ReadonlyArray<Evidence>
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
        evidence: ReadonlyArray<Evidence>
        scans: ReadonlyArray<Readonly<{ id: string; state: AttachmentScanStateValue["value"] }>>
        guards: ReadonlyArray<D1PreparedStatement>
        effects: ReadonlyArray<D1PreparedStatement>
      }>
    | SystemAttachmentError
  > {
    const repository = new AttachmentRepository(this.c)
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

    const evidence: Evidence[] = []
    const scans: Array<Readonly<{ id: string; state: AttachmentScanStateValue["value"] }>> = []
    const guards: D1PreparedStatement[] = []
    const effects: D1PreparedStatement[] = []

    for (const id of [...ids.data].sort()) {
      const attachment = await repository.findById(id)

      if (attachment instanceof Error) {
        return attachment
      }

      if (attachment === null) {
        return new SystemAttachmentError(
          "not_found",
          "attachment_not_found",
          "添付が見つかりません",
        )
      }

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
        attachment.createdAt > input.at ||
        (attachment.linkedAt !== null && attachment.linkedAt > input.at)
      ) {
        return new SystemAttachmentError(
          "validation",
          "attachment_changed",
          "添付の状態を確認できません",
        )
      }

      if (!new AttachmentScanStateValue({ value: attachment.scanState }).isAccepted) {
        return new SystemAttachmentError(
          "validation",
          `attachment_scan_${attachment.scanState}`,
          attachment.scanState === "infected"
            ? "添付の内容の検査で有害と判定されました"
            : attachment.scanState === "failed"
              ? "添付の内容を検査できませんでした"
              : "添付の内容の検査が終わっていません",
        )
      }

      scans.push({ id, state: attachment.scanState })

      evidence.push({
        id,
        sha256: attachment.plaintextSha256,
        fileName: attachment.fileName,
        contentType: attachment.contentType,
        byteSize: attachment.byteSize,
      })

      guards.push(batchGuard(this.c.env.DB, repository.currentCondition(attachment)))

      if (status === "pending") {
        effects.push(...repository.prepareSave(attachment, attachment.link(input.at)))
      }
    }

    if (input.expected !== undefined) {
      const expected = z.array(evidenceSchema).max(10).safeParse(input.expected)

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
  }
}
