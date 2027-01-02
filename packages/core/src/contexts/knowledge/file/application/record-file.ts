import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { FileRepository } from "@open-base/core/knowledge/file/infrastructure/repositories/file.repository"
import type { HiddenProjectIds } from "@open-base/core/knowledge/file/domain/values/hidden-project-ids.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { FileEntity } from "@open-base/core/knowledge/file/domain/entities/file.entity"
import { FileChangeValue } from "@open-base/core/knowledge/file/domain/values/file-change.value"
import { omitKeys } from "@open-base/core/lib/utils"

type Deps = Readonly<{
  fileRepository: FileRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  folder?: string | null
  visibility?: "any" | "all"
  attachment_id: string
  sha256: string
  file_name: string
  content_type: string
  byte_size: number
  /** 最初の版で付ける記録。次の版からは空にする。 */
  links: ReadonlyArray<Readonly<{ type: string; id: string }>>
  key: string
  /** 本人に見せない案件を選ぶ。案件の決まりは案件の側が持つので、入口が渡す。 */
  hiddenProjectIds: HiddenProjectIds
  writableTypes?: ReadonlyArray<string>
  /** 付ける記録が全てあるか。持ち主は別の業務なので、入口が読んで渡す。 */
  areLinkedRecordsKnown: boolean
}>

/**
 * ファイルの版を一つ足す。最初の版は記録に付け、次の版からは本体の差し替えか題名の直しにする。同じ冪等キーの再送は保存済みの
 * 版を返し、内容が違えば断る。
 */
export class RecordFile {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new FileChangeValue(
      omitKeys(props, ["key", "areLinkedRecordsKnown", "writableTypes", "hiddenProjectIds"]),
    )

    const loaded = await this.deps.fileRepository.load(props.id, props.key, props.hiddenProjectIds)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const file = loaded.latest ? loaded.latest.change(command) : FileEntity.open(command)

    if (file instanceof ApplicationError) {
      return file
    }

    if (!props.areLinkedRecordsKnown) {
      return new NotFoundError("file_linked_record_not_found")
    }

    return this.deps.fileRepository.save(
      file,
      props.key,
      props.hiddenProjectIds,
      props.writableTypes,
    )
  }
}
