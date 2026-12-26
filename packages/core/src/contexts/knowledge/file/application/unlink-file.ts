import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { FileRepository } from "@open-base/core/knowledge/file/infrastructure/repositories/file.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { FileLinkValue } from "@open-base/core/knowledge/file/domain/values/file-link.value"

type Deps = Readonly<{
  fileRepository: FileRepository
}>

type Props = Readonly<{ file_id: string; type: string; id: string }>

/**
 * ファイルを記録から外す。版は消えない。どの記録にも付かないファイルは、だれが見てよいかが決まらないので、最後の一つは外さず、
 * 消す操作に任せる。もう外れていれば何もせずに同じ答えを返すので、再送できる。
 */
export class UnlinkFile {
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

    if (!links.some((saved) => saved.equals(link))) {
      return { id: props.file_id, link }
    }

    if (links.length === 1) {
      return new ConflictError("file_last_link")
    }

    return this.deps.fileRepository.unlink(props.file_id, link)
  }
}
