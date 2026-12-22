import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { AffiliationRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  affiliationsRepository: AffiliationRepository
}> &
  AffiliationDeletionReferences<WriteEffect>

/** 合成側が他の業務の公開操作から用意する。 */
export type AffiliationDeletionReferences<Effect extends object> = Readonly<{
  /** 連絡先のどの版もこの所属を持ち主にしていないことを確かめる文。 */
  unreferenced: (affiliationId: string) => readonly Effect[]
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/**
 * 所属を全ての版ごと消す。所属は危険度の低い記録なので、終わった所属も取り消した所属も消せる。役割、メモ、連絡先が指す
 * 所属と、別の所属が異動先として指す所属は消さない。読んだ最新の版を前提にし、消したことは監査に残す。再送は無い所属と
 * して返す。
 */
export class DeleteAffiliation {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new RevisionToDelete(props)

    const result = await this.deps.affiliationsRepository.delete(
      command,
      this.deps.unreferenced(command.id),
    )

    if (!(result instanceof ApplicationError)) {
      return result
    }

    if (result.code === "catalog_record_unavailable") {
      return new NotFoundError("affiliation_not_found", undefined, { cause: result })
    }

    if (result.code === "catalog_revision_conflict") {
      return new ConflictError("affiliation_revision_conflict", undefined, { cause: result })
    }

    return new ConflictError("affiliation_referenced", undefined, { cause: result })
  }
}
