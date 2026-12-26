import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { LeadRepository } from "@open-base/core/marketing/lead/infrastructure/repositories/lead.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  leadRepository: LeadRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  /** キャンペーンの名簿に居るか、活動か、商談か問い合わせの最新の版が指しているか、ファイルが付いているか。指す側は別の業務なので、入口が読んで渡す。 */
  isReferenced: boolean
}>

/**
 * 誤って入れたリードを全ての版ごと消す。断られた相手と、宣伝のメールの同意か拒否を記録した相手は、消すと次の名簿で
 * もう一度声を掛けてしまうので消さず、対象外にして残す。別のリードが残した方として指すリードと、ほかの業務の記録が指す
 * リードも消さない。読んだ最新の版を前提にし、消したことは監査に残し、氏名や番号は残さない。再送は無いリードとして返す。
 */
export class DeleteLead {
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

    const lead = await this.deps.leadRepository.find(command.id)

    if (lead === null) {
      return new NotFoundError("lead_not_found")
    }

    if (lead.revision !== command.expected_revision) {
      return new ConflictError("lead_revision_conflict")
    }

    if (lead.isRetained) {
      return new ConflictError("lead_consent_retained")
    }

    if (props.isReferenced || (await this.deps.leadRepository.isSurvivor(command.id))) {
      return new ConflictError("lead_referenced")
    }

    const result = await this.deps.leadRepository.delete(command)

    if (result instanceof NotFoundError) {
      return new NotFoundError("lead_not_found", undefined, { cause: result })
    }

    // 同じバッチで断られるのは、読んだ後に版が進んだときだけ。
    if (result instanceof ApplicationError) {
      return new ConflictError("lead_revision_conflict", undefined, { cause: result })
    }

    return result
  }
}
