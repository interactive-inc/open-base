import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { FileRepository } from "@open-base/core/knowledge/file/infrastructure/repositories/file.repository"
import type { HiddenProjectIds } from "@open-base/core/knowledge/file/domain/values/hidden-project-ids.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  fileRepository: FileRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  /** 操作する人が記録を直せると入口が確かめた、付け先の種類。 */
  writableTypes: ReadonlyArray<string>
  /** 本人に見せない案件を選ぶ。案件の決まりは案件の側が持つので、入口が渡す。 */
  hiddenProjectIds: HiddenProjectIds
}>

/**
 * ファイルを全ての版と付け先ごと消す。読んだ最新の版を前提にし、消したことは監査に残す。再送は無いファイルとして返す。消すと
 * 戻せないので、確かめた後に別の種類の記録にも付いたファイルは、消さずに断る。
 */
export class DeleteFile {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const target = new RevisionToDelete({
      id: props.id,
      expected_revision: props.expected_revision,
    })

    const result = await this.deps.fileRepository.delete(
      target,
      props.writableTypes,
      props.hiddenProjectIds,
    )

    if (result instanceof NotFoundError) {
      return new NotFoundError("file_not_found", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("file_revision_conflict", undefined, { cause: result })
    }

    return result
  }
}
