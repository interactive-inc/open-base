import { SystemAttachmentEvidenceRepository } from "@open-base/core/system/attachment/infrastructure/repositories/system-attachment-evidence.repository"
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

    const evidence: Evidence[] = []
    const scans: Array<Readonly<{ id: string; state: AttachmentScanStateValue["value"] }>> = []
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

        if (attachment.scan === null || !AttachmentScanStateValue.isValid(attachment.scan)) {
          return new SystemAttachmentError(
            "validation",
            "attachment_scan_pending",
            "添付の内容の検査が終わっていません",
          )
        }

        if (!new AttachmentScanStateValue({ value: attachment.scan }).isAccepted) {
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

        const snapshot = evidenceSchema.parse({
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
