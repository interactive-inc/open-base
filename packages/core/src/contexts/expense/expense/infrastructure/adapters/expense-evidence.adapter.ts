import { ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ExpenseEntity } from "@open-base/core/expense/expense/domain/entities/expense.entity"
import { SystemAttachmentEvidence } from "@open-base/core/attachment/attachment/interface/operations/system-attachment-evidence"

/** 経費の証憑を、立て替えた本人のSystemの添付として、内容と状態を固定して確かめて紐付ける。 */
export class ExpenseEvidenceAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 新しく足した証憑は紐付け、仕訳の下書きに結ぶ証憑は変わっていないことを確かめる文を返す。 */
  async prepare(expense: ExpenseEntity, isJournaled: boolean) {
    if (expense.addedEvidence.length) {
      return this.verify(expense, expense.addedEvidence, expense.reusedAttachmentIds)
    }

    if (isJournaled && expense.version.status === "approved") {
      return this.verify(
        expense,
        expense.version.evidence,
        new Set(expense.version.evidence.map((item) => item.attachment_id)),
      )
    }

    return []
  }

  private async verify(
    expense: ExpenseEntity,
    items: ExpenseEntity["addedEvidence"],
    linked: ReadonlySet<string>,
  ) {
    const prepared = await new SystemAttachmentEvidence(this.c).prepare({
      attachmentIds: items.map((item) => item.attachment_id),
      ownerAccountId: expense.claimant.account_id,
      linkedAttachmentIds: linked,
      expected: items.map((item) => ({
        id: item.attachment_id,
        sha256: item.sha256,
        fileName: item.file_name,
        contentType: item.content_type,
        byteSize: item.byte_size,
      })),
      at: this.c.var.revisions.access.now,
    })

    if (prepared instanceof Error) {
      return prepared.kind === "unexpected" || prepared.kind === "unavailable"
        ? new UnavailableError("expense_evidence_unavailable", undefined, { cause: prepared })
        : new ConflictError("expense_evidence_invalid", undefined, { cause: prepared })
    }

    return [...prepared.guards, ...prepared.effects]
  }
}
