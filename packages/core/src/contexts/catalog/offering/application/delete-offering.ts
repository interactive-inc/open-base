import type { OfferingRepository } from "@open-base/core/catalog/offering/infrastructure/repositories/offering.repository"
import type { Context, WriteEffect } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  unreferenced: (offeringId: string) => readonly WriteEffect[]
  offeringRepository: OfferingRepository
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/**
 * 商品・サービスを全ての版ごと消す。商品・サービスは危険度の低い記録なので、提供を終えた記録も誤って登録した記録も
 * 消せる。在庫の品目、見積、受注、案件のどれかの版が商品を指している間は消さない。読んだ最新の版を前提にし、消した
 * ことは監査に残す。再送は無い記録として返す。
 */
export class DeleteOffering {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new RevisionToDelete(props)
    const result = await this.deps.offeringRepository.delete(
      command,
      this.deps.unreferenced(command.id),
    )
    if (result === "catalog_record_unavailable") return "offering_unavailable"
    if (result === "catalog_revision_conflict") return "offering_revision_conflict"
    if (typeof result === "string") return "offering_referenced"
    return result
  }
}
