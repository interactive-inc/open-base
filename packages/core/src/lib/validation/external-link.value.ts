type Props = Readonly<{ kind: string; id: string }>

/**
 * 別のシステムで同じ記録を指す「種類と ID」の組。同じ記録かは、種類と ID の完全一致だけで決める。種類が `email`
 * の ID だけは小文字にそろえる。名前やメールの似方からは同じ記録と推測しない。
 *
 * 形の検査は受け取る側が行う。受け取る側のスキーマは、ほかの項目に誤りがあってもこの値を作るため、ここでは
 * 例外を投げない。
 */
export class ExternalLinkValue {
  readonly kind: string
  readonly id: string

  constructor(props: Props) {
    this.kind = props.kind
    this.id = props.kind === "email" ? props.id.toLowerCase() : props.id

    Object.freeze(this)
  }

  /** 同じ種類と ID を二度持たない並びか。 */
  static areDistinct(this: void, links: readonly Props[]) {
    return new Set(links.map((link) => JSON.stringify([link.kind, link.id]))).size === links.length
  }
}
