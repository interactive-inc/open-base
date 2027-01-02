import { NotFoundError } from "@open-base/core/lib/errors"
import type { FileRepository } from "@open-base/core/knowledge/file/infrastructure/repositories/file.repository"
import type { HiddenProjectIds } from "@open-base/core/knowledge/file/domain/values/hidden-project-ids.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { FileLinkValue } from "@open-base/core/knowledge/file/domain/values/file-link.value"

type Deps = Readonly<{
  fileRepository: FileRepository
}>

type Props = Readonly<{
  file_id: string
  type: string
  id: string
  /** 付ける記録があるか。持ち主は別の業務なので、入口が読んで渡す。 */
  isRecordKnown: boolean
  /** 本人に見せない案件を選ぶ。案件の決まりは案件の側が持つので、入口が渡す。 */
  hiddenProjectIds: HiddenProjectIds
}>

/** ファイルを、別の記録にも付ける。もう付いていれば何もせずに同じ答えを返すので、再送できる。 */
export class LinkFile {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const link = new FileLinkValue({ type: props.type, id: props.id })
    const links = await this.deps.fileRepository.links(props.file_id)

    if (links.length === 0) {
      return new NotFoundError("file_not_found")
    }

    if (links.some((saved) => saved.equals(link))) {
      return { id: props.file_id, link }
    }

    if (!props.isRecordKnown) {
      return new NotFoundError("file_linked_record_not_found")
    }

    return this.deps.fileRepository.link(props.file_id, link, props.hiddenProjectIds)
  }
}
