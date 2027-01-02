import { ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAttachmentEvidence } from "@open-base/core/attachment/attachment/interface/operations/system-attachment-evidence"

type AddedDocument = Readonly<{
  attachment_id: string
  sha256: string
  file_name: string
  content_type: string
  byte_size: number
}>

/** 署名の記録に新しく結ぶ書類を、記録する本人のSystemの添付として確かめて紐付ける。 */
export class SignatureDocumentAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepareLinks(documents: readonly AddedDocument[]) {
    if (documents.length === 0) {
      return []
    }

    const prepared = await new SystemAttachmentEvidence(this.c).prepare({
      attachmentIds: documents.map((document) => document.attachment_id),
      ownerAccountId: this.c.var.revisions.access.accountId,
      linkedAttachmentIds: new Set(),
      expected: documents.map((document) => ({
        id: document.attachment_id,
        sha256: document.sha256,
        fileName: document.file_name,
        contentType: document.content_type,
        byteSize: document.byte_size,
      })),
      at: this.c.var.revisions.access.now,
    })

    if (prepared instanceof Error) {
      return prepared.kind === "unexpected" || prepared.kind === "unavailable"
        ? new UnavailableError("signature_document_unavailable", undefined, { cause: prepared })
        : new ConflictError("signature_document_invalid", undefined, { cause: prepared })
    }

    return [...prepared.guards, ...prepared.effects]
  }
}
