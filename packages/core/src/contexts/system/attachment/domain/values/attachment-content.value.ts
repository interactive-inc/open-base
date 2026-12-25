import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"

type Props = Readonly<{
  contentType: string
  byteSize: number
  fileName: string
}>

/** 種類の書式（`text/html` や `text/plain; charset=utf-8`）。応答の見出しに入れられない文字を記録に残さない。 */
const CONTENT_TYPE = /^[\w!#$%&'*+.^`|~-]+\/[\w!#$%&'*+.^`|~-]+(?: *;[\x20-\x7e]*)?$/

/** 業務の記録へ写すときの長さと同じ。 */
const MAX_CONTENT_TYPE_LENGTH = 255

/** 本体はWorkerのメモリ上で暗号化するため、ストリーミング不要な上限に固定する。 */
const MAX_BYTE_SIZE = 25 * 1024 * 1024

const MAX_FILE_NAME_LENGTH = 255

/**
 * 預かる添付の種類、大きさ、名前。種類は送る側の申告で、中身とは照らしていないので、どの種類も受け取って記録だけする。
 * 開いた人の画面で動かないようにするのは、本体を返す入口の仕事。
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

    if (violation === "byte_size_exceeded") {
      return new SystemAttachmentError(
        "payload_too_large",
        "attachment_byte_size_exceeded",
        "添付が上限サイズを超えています",
      )
    }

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

    if (props.byteSize <= 0) {
      return "empty_content"
    }

    if (props.byteSize > MAX_BYTE_SIZE) {
      return "byte_size_exceeded"
    }

    const fileName = props.fileName.trim()

    if (fileName === "") {
      return "file_name_empty"
    }

    return fileName.length > MAX_FILE_NAME_LENGTH ? "file_name_too_long" : null
  }
}
