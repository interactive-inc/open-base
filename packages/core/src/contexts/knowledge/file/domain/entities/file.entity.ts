import { ConflictError } from "@open-base/core/lib/errors"
import type { FileChangeValue } from "@open-base/core/knowledge/file/domain/values/file-change.value"

type Props = Readonly<{
  version: FileChangeValue
  /** この版で新しい添付を本体にしたか。保存のときに添付を紐付ける。題名だけを直した版と、保存済みの版では偽。 */
  isAttachmentAdded: boolean
}>

/** 業務の記録に付けるファイル。差し替えても、題名を直しても、前の版を残す。 */
export class FileEntity {
  readonly version
  readonly isAttachmentAdded

  constructor(props: Props) {
    this.version = props.version
    this.isAttachmentAdded = props.isAttachmentAdded
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: FileChangeValue) {
    return command.expected_revision === 0
      ? new FileEntity({ version: command, isAttachmentAdded: true })
      : new ConflictError("file_revision_conflict")
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。添付が前の版と同じなら、題名だけの直しとして扱う。 */
  change(command: FileChangeValue) {
    // 以前の入力形式で上書きしても、分類や閲覧の制限を誤って解除しない。
    if (this.version.visibility === "all" && command.visibility === undefined) {
      return new ConflictError("file_visibility_required")
    }

    if (this.version.folder && command.folder === undefined) {
      return new ConflictError("file_folder_required")
    }

    return command.expected_revision === this.revision
      ? new FileEntity({
          version: command,
          isAttachmentAdded: !command.hasSameAttachment(this.version),
        })
      : new ConflictError("file_revision_conflict")
  }
}
