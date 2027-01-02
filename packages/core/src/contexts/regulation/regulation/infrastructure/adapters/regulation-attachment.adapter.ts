import { ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAttachmentEvidence } from "@open-base/core/attachment/attachment/interface/operations/system-attachment-evidence"

/** 添付の原本と照らす文書の項目。 */
type Document = Readonly<{
  attachment_id: string
  sha256: string
  file_name: string
  content_type: string
  byte_size: number
}>

export class RegulationAttachmentAdapter {
  constructor(private readonly c: Context) {}
  async documents(input: Readonly<{ added: readonly Document[]; accountId: string; now: Date }>) {
    const evidence = new SystemAttachmentEvidence(this.c)

    const prepared = await evidence.prepare({
      attachmentIds: input.added.map((document) => document.attachment_id),
      ownerAccountId: input.accountId,
      linkedAttachmentIds: new Set(),
      expected: input.added.map((document) => ({
        id: document.attachment_id,
        sha256: document.sha256,
        fileName: document.file_name,
        contentType: document.content_type,
        byteSize: document.byte_size,
      })),
      at: input.now,
    })

    if (prepared instanceof Error) {
      if (prepared.kind === "unexpected" || prepared.kind === "unavailable") {
        return new UnavailableError("regulation_document_unavailable", undefined, {
          cause: prepared,
        })
      }

      return new ConflictError("regulation_document_invalid", undefined, { cause: prepared })
    }

    return [...prepared.guards, ...prepared.effects]
  }
}
