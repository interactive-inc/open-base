import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  peopleRepository: PersonRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  /** 所属、連絡先、取引先、問い合わせ、個人情報の請求、株主名簿、商談、見積、契約、購買のどれかの版か、リードの最新の版か、活動が、この人物を指しているか、ファイルが付いているか。上の業務のことなので、入口が確かめて渡す。 */
  isReferenced: boolean
}>

/**
 * 社外の人物を全ての版ごと消す。人物は危険度の低い記録なので、利用停止の人物も誤って登録した人物も消せる。メモか他の
 * 業務の記録が指している人物は消さず、指す側を先に消すまで断る。読んだ最新の版を前提にし、消したことは監査に残す。
 * 外部リンクの写しと登録の受付も消えるので、同じ冪等キーで登録を送り直すと新しい人物として扱う。再送は無い人物として
 * 返す。
 */
export class DeletePerson {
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
      return new ConflictError("person_referenced")
    }

    const result = await this.deps.peopleRepository.delete(command)

    if (!(result instanceof ApplicationError)) {
      return result
    }

    if (result instanceof NotFoundError) {
      return new NotFoundError("person_not_found", undefined, { cause: result })
    }

    if (result.code === "catalog_revision_conflict") {
      return new ConflictError("person_revision_conflict", undefined, { cause: result })
    }

    return new ConflictError("person_referenced", undefined, { cause: result })
  }
}
