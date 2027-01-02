import { SystemAttachmentError } from "@open-base/core/attachment/attachment/domain/errors"

type Props = Readonly<{
  contentType: string
  byteSize: number
  fileName: string
}>

/** 種類の書式（`text/html` や `text/plain; charset=utf-8`）。応答の見出しに入れられない文字を記録に残さない。 */
const CONTENT_TYPE = /^[\w!#$%&'*+.^`|~-]+\/[\w!#$%&'*+.^`|~-]+(?: *;[\x20-\x7e]*)?$/

/** 業務の記録へ写すときの長さと同じ。 */
const MAX_CONTENT_TYPE_LENGTH = 255

/** 多くの OS のファイル名の上限と同じ。これより長いと、受け取った側がその名前で保存できない。 */
const MAX_FILE_NAME_LENGTH = 255

/**
 * 預かる添付の種類、大きさ、名前。種類は送る側の申告で、中身とは照らしていないので、どの種類も受け取って記録だけする。
 * 開いた人の画面で動かないようにするのは、本体を返す入口の仕事。大きさも申告で、本体を書く時に届いた量と照らす。上限は無い。
 */
export class AttachmentContentValue {
  readonly contentType: string
  readonly byteSize: number
  readonly fileName: string

  private constructor(props: Props) {
    this.contentType = props.contentType
    this.byteSize = props.byteSize
    this.fileName = props.fileName

    Object.freeze(this)
  }

  /** 汎用の添付として受け入れる。種類の申告が無ければ、種類の分からないファイルとする。違反があれば最初の 1 件を返す。 */
  static create(props: Props): AttachmentContentValue | SystemAttachmentError {
    const contentType = props.contentType || "application/octet-stream"
    const violation = AttachmentContentValue.findViolation({ ...props, contentType })

    if (violation !== null) {
      return new SystemAttachmentError(
        "validation",
        `attachment_${violation}`,
        "添付を受け付けられません",
      )
    }

    return new AttachmentContentValue({
      contentType,
      byteSize: props.byteSize,
      fileName: props.fileName.trim(),
    })
  }

  private static findViolation(props: Props) {
    if (
      !CONTENT_TYPE.test(props.contentType) ||
      props.contentType.length > MAX_CONTENT_TYPE_LENGTH
    ) {
      return "content_type_invalid"
    }

    if (!Number.isSafeInteger(props.byteSize) || props.byteSize < 0) {
      return "byte_size_invalid"
    }

    if (props.byteSize === 0) {
      return "empty_content"
    }

    const fileName = props.fileName.trim()

    if (fileName === "") {
      return "file_name_empty"
    }

    return fileName.length > MAX_FILE_NAME_LENGTH ? "file_name_too_long" : null
  }
}
