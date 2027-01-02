import { SystemAttachmentError } from "@open-base/core/attachment/attachment/domain/errors"

type Props = Readonly<{
  offset: number
  length: number
  byteSize: number
  isPartial: boolean
}>

/** 添付の本体のうち、返す範囲。 */
export class AttachmentRangeValue {
  readonly offset: number
  readonly length: number
  /** 本体の全部の大きさ。 */
  readonly byteSize: number
  /** 範囲を指定された。全部を指す指定でも true。 */
  readonly isPartial: boolean

  private constructor(props: Props) {
    this.offset = props.offset
    this.length = props.length
    this.byteSize = props.byteSize
    this.isPartial = props.isPartial

    Object.freeze(this)
  }

  static whole(byteSize: number): AttachmentRangeValue {
    return new AttachmentRangeValue({ offset: 0, length: byteSize, byteSize, isPartial: false })
  }

  /**
   * HTTP の `Range` の指定を読む。指定が無い、書式が読めない、範囲が複数ある時は、全部を返す（RFC 9110 14.2 は無視を許す）。
   * 本体に一つも重ならない範囲だけを断る。
   */
  static create(
    props: Readonly<{ requested: string | undefined; byteSize: number }>,
  ): AttachmentRangeValue | SystemAttachmentError {
    const matched = /^bytes=(\d*)-(\d*)$/i.exec(props.requested ?? "")
    const from = matched?.[1] ?? ""
    const to = matched?.[2] ?? ""

    if ((from === "" && to === "") || (from !== "" && to !== "" && Number(to) < Number(from))) {
      return AttachmentRangeValue.whole(props.byteSize)
    }

    // 始まりの無い指定は、末尾からの長さを指す。
    const offset = from === "" ? Math.max(0, props.byteSize - Number(to)) : Number(from)

    if (offset >= props.byteSize) {
      return new SystemAttachmentError(
        "range_not_satisfiable",
        "attachment_range_not_satisfiable",
        "指定された範囲は、添付の大きさを超えています",
      )
    }

    const end = from === "" || to === "" ? props.byteSize : Number(to) + 1

    return new AttachmentRangeValue({
      offset,
      length: Math.min(end, props.byteSize) - offset,
      byteSize: props.byteSize,
      isPartial: true,
    })
  }

  /** HTTP の `Content-Range` の書式。 */
  get contentRange(): string {
    return `bytes ${this.offset}-${this.offset + this.length - 1}/${this.byteSize}`
  }
}
