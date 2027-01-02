type Props = Readonly<{ byteSize: number; partByteSize: number }>

/** 同じサイズに区切って送る添付。番号は 1 から始め、最後の部分だけ短くなることがある。 */
export class AttachmentPartsValue {
  private readonly byteSize: number
  private readonly partByteSize: number
  readonly count: number

  constructor(props: Props) {
    if (!Number.isSafeInteger(props.byteSize) || props.byteSize < 0) {
      throw new RangeError("invalid_attachment_byte_size")
    }

    if (!Number.isSafeInteger(props.partByteSize) || props.partByteSize < 1) {
      throw new RangeError("invalid_attachment_part_byte_size")
    }

    this.byteSize = props.byteSize
    this.partByteSize = props.partByteSize
    // 空の添付を 1 回で送る場合も番号を割り当てる。
    this.count = Math.max(1, Math.ceil(this.byteSize / this.partByteSize))

    Object.freeze(this)
  }

  /** offset は先頭からのバイト数。存在しない番号は範囲を返さない。 */
  range(partNumber: number): Readonly<{ offset: number; length: number }> | null {
    if (!Number.isSafeInteger(partNumber) || partNumber < 1 || partNumber > this.count) {
      return null
    }

    const offset = (partNumber - 1) * this.partByteSize

    return { offset, length: Math.min(this.partByteSize, this.byteSize - offset) }
  }

  /** 受信を確認した番号を除き、小さい順に返す。必要な件数で読み取りを止められる。 */
  *missing(receipts: Iterable<Readonly<{ partNumber: number }>>): Generator<number, void> {
    const received = new Set<number>()

    for (const receipt of receipts) {
      received.add(receipt.partNumber)
    }

    for (let number = 1; number <= this.count; number++) {
      if (!received.has(number)) {
        yield number
      }
    }
  }
}
