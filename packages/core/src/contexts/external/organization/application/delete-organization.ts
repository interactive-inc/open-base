import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  organizationsRepository: OrganizationRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  /** 所属、連絡先、取引先、問い合わせ、個人情報の第三者提供、株主名簿のどれかの版か、リードの最新の版が、この組織を指しているか、ファイルが付いているか。上の業務のことなので、入口が確かめて渡す。 */
  isReferenced: boolean
}>

/**
 * 社外の組織を全ての版ごと消す。組織は危険度の低い記録なので、利用停止の組織も誤って登録した組織も消せる。部署、メモ、
 * 組織どうしの関係、他の業務の記録が指している組織は消さず、指す側を先に消すまで断る。読んだ最新の版を前提にし、ログは
 * 残さない。外部リンクの写しと登録の受付も消えるので、同じ冪等キーで登録を送り直すと新しい組織として扱う。再送は無い
 * 組織として返す。
 */
export class DeleteOrganization {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new RevisionToDelete({
      id: props.id,
      expected_revision: props.expected_revision,
    })

    if (props.isReferenced) {
      return new ConflictError("organization_referenced")
    }

    const result = await this.deps.organizationsRepository.delete(command)

    if (!(result instanceof ApplicationError)) {
      return result
    }

    if (result instanceof NotFoundError) {
      return new NotFoundError("organization_not_found", undefined, { cause: result })
    }

    if (result.code === "catalog_revision_conflict") {
      return new ConflictError("organization_revision_conflict", undefined, { cause: result })
    }

    return new ConflictError("organization_referenced", undefined, { cause: result })
  }
}
