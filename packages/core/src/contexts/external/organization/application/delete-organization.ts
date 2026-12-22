import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  organizationsRepository: OrganizationRepository
}> &
  OrganizationDeletionReferences<WriteEffect>

/** 合成側が他の業務の公開操作から用意する。 */
export type OrganizationDeletionReferences<Effect extends object> = Readonly<{
  /** 所属、連絡先、取引先、問い合わせ、個人情報の請求、株主名簿のどの版もこの組織を指していないことを確かめる文。 */
  unreferenced: (organizationId: string) => readonly Effect[]
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/**
 * 社外の組織を全ての版ごと消す。組織は危険度の低い記録なので、利用停止の組織も誤って登録した組織も消せる。部署、メモ、
 * 他の業務の記録が指している組織は消さず、指す側を先に消すまで断る。読んだ最新の版を前提にし、消したことは監査に残す。
 * 外部リンクの写しと登録の受付も消えるので、同じ冪等キーで登録を送り直すと新しい組織として扱う。再送は無い組織として
 * 返す。
 */
export class DeleteOrganization {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new RevisionToDelete(props)

    const result = await this.deps.organizationsRepository.delete(
      command,
      this.deps.unreferenced(command.id),
    )

    if (!(result instanceof ApplicationError)) {
      return result
    }

    if (result.code === "catalog_record_unavailable") {
      return new NotFoundError("organization_not_found", undefined, { cause: result })
    }

    if (result.code === "catalog_revision_conflict") {
      return new ConflictError("organization_revision_conflict", undefined, { cause: result })
    }

    return new ConflictError("organization_referenced", undefined, { cause: result })
  }
}
