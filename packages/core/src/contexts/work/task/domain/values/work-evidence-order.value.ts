import { hasUniqueKeys } from "@open-base/core/lib/utils"

type Item = Readonly<{ attachmentId: string; sha256: string }>

type Props = Readonly<{ items: readonly Item[] }>

/** 作業の証拠。添付を識別子順にそろえ、同じ集合なら入力順にかかわらず同じ要約値になるようにする。 */
export class WorkEvidenceOrderValue {
  readonly ordered: readonly Item[]

  constructor(props: Props) {
    this.ordered = Object.freeze(
      props.items.toSorted((left, right) =>
        left.attachmentId < right.attachmentId
          ? -1
          : left.attachmentId > right.attachmentId
            ? 1
            : 0,
      ),
    )

    Object.freeze(this)
  }

  /** 同じ添付はハッシュを変えても重ねられない。 */
  static hasDistinctAttachments(this: void, items: readonly Item[]): boolean {
    return hasUniqueKeys(items, (item) => item.attachmentId)
  }
}
