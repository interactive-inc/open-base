import type { Context } from "@open-base/core/lib/database/execution-context"
import { ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import { SystemAttachmentEvidence } from "@open-base/core/attachment/attachment/interface/operations/system-attachment-evidence"

/** 台帳の版が添付を指す項目。名前や大きさは写さず、識別子と内容のハッシュだけを持つ。 */
type Reference = Readonly<{ attachment_id: string; sha256: string }>

type Input = Readonly<{
  /** この版が指す添付。付けていない項目は null のまま渡せる。 */
  attachments: ReadonlyArray<Reference | null | undefined>
  /** 直前の版が指していた添付。ほかの人が預けたものも、確かめ直さずに引き継ぐ。 */
  kept?: ReadonlyArray<Reference | null | undefined>
  /** 一つの書類を分け合う別の記録が、すでに指している添付。預けた本人だけがもう一度使える。 */
  shared?: ReadonlyArray<Reference | null | undefined>
}>

/**
 * 識別子とハッシュだけで添付を指す台帳が、版の追記と同じバッチで添付を紐付けるための文を用意する。
 * 紐付けない添付は、預けてから1日で掃除されて消えるため、台帳だけを残す保存をさせない。
 */
export class SystemAttachmentLinks {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 新しく足した添付を、記録する本人のものとして確かめて紐付ける。存在、持ち主、ハッシュ、検査のどれかが違えば断る。 */
  async prepare(
    input: Input,
  ): Promise<ReadonlyArray<D1PreparedStatement> | ConflictError | UnavailableError> {
    const kept = this.present(input.kept)

    const added = this.present(input.attachments).filter(
      (item) =>
        !kept.some(
          (held) => held.attachment_id === item.attachment_id && held.sha256 === item.sha256,
        ),
    )

    if (added.length === 0) {
      return []
    }

    const access = this.c.var.revisions.access
    const ids = [...new Set(added.map((item) => item.attachment_id))]
    const shared = new Set(this.present(input.shared).map((held) => held.attachment_id))

    const prepared = await new SystemAttachmentEvidence(this.c).prepare({
      attachmentIds: ids,
      ownerAccountId: access.accountId,
      linkedAttachmentIds: new Set(ids.filter((id) => shared.has(id))),
      at: access.now,
    })

    if (prepared instanceof Error) {
      return prepared.kind === "unexpected" || prepared.kind === "unavailable"
        ? new UnavailableError("record_attachment_unavailable", undefined, { cause: prepared })
        : new ConflictError("record_attachment_invalid", undefined, { cause: prepared })
    }

    const digests = new Map(prepared.evidence.map((item) => [item.id, item.sha256]))

    if (added.some((item) => digests.get(item.attachment_id) !== item.sha256)) {
      return new ConflictError("record_attachment_invalid")
    }

    return [...prepared.guards, ...prepared.effects]
  }

  private present(items: ReadonlyArray<Reference | null | undefined> = []): Reference[] {
    return items.filter((item): item is Reference => item !== null && item !== undefined)
  }
}
