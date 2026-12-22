import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  peopleRepository: PersonRepository
}> &
  PersonDeletionReferences<WriteEffect>

/** 合成側が他の業務の公開操作から用意する。 */
export type PersonDeletionReferences<Effect extends object> = Readonly<{
  /** 所属、連絡先、取引先、問い合わせ、個人情報の請求、株主名簿のどの版もこの人物を指していないことを確かめる文。 */
  unreferenced: (personId: string) => readonly Effect[]
}>

type Props = Readonly<{ id: string; expected_revision: number }>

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
    const command = new RevisionToDelete(props)

    const result = await this.deps.peopleRepository.delete(
      command,
      this.deps.unreferenced(command.id),
    )

    if (!(result instanceof ApplicationError)) {
      return result
    }

    if (result.code === "catalog_record_unavailable") {
      return new NotFoundError("person_not_found", undefined, { cause: result })
    }

    if (result.code === "catalog_revision_conflict") {
      return new ConflictError("person_revision_conflict", undefined, { cause: result })
    }

    return new ConflictError("person_referenced", undefined, { cause: result })
  }
}
