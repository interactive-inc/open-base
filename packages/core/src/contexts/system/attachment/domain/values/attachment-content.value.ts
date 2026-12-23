import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"

type Props = Readonly<{
  contentType: string
  byteSize: number
  fileName: string
}>

/** Systemが保管できる汎用添付のMIME type。業務上の書類種別は各業務contextが所有する。 */
const CONTENT_TYPES: ReadonlyArray<string> = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/heic",
]

/** 本体はWorkerのメモリ上で暗号化するため、ストリーミング不要な上限に固定する。 */
const MAX_BYTE_SIZE = 25 * 1024 * 1024

const MAX_FILE_NAME_LENGTH = 255

/** 預かる添付の種類、大きさ、名前。 */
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

  /** 汎用の添付として受け入れる。違反があれば最初の 1 件を返す。 */
  static create(props: Props): AttachmentContentValue | SystemAttachmentError {
    const violation = CONTENT_TYPES.includes(props.contentType)
      ? AttachmentContentValue.findStorageViolation(props)
      : "content_type_not_allowed"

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

    return new AttachmentContentValue(props)
  }

  /** 種類を所有側で確かめた内容でも守る、保管の大きさと名前の上限。 */
  static isStorable(props: Omit<Props, "contentType">): boolean {
    return AttachmentContentValue.findStorageViolation(props) === null
  }

  private static findStorageViolation(props: Omit<Props, "contentType">) {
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
