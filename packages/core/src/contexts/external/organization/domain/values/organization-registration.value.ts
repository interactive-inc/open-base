import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"

type Props = Readonly<{
  name: string
  aliases?: string[] | undefined
  links: { kind: string; id: string }[]
  matchLinks?: { kind: string; id: string }[] | undefined
  reason?: string | undefined
}>

/**
 * 外部リンクで組織を探し、無ければ作る登録。渡した外部リンクのどれかを最新の版に持つ組織があれば、足りない外部リンク
 * と、渡した名称を含む別名を足す。名称、法人番号、状態は変えない。照合は外部リンクの種類と ID の完全一致だけで、
 * 名称や別名の一致では照合しない。`matchLinks` は照合だけに使い、組織には足さない。種類の付け方を変えた後も、前の種類で
 * 登録した組織を見つけるために渡す。
 */
export class OrganizationRegistrationValue {
  readonly name: string
  readonly aliases: string[]
  readonly links: { kind: string; id: string }[]
  readonly matchLinks: { kind: string; id: string }[]
  readonly reason: string | undefined

  constructor(props: Props) {
    this.name = props.name.trim()
    this.aliases = (props.aliases ?? []).map((alias) => alias.trim())
    this.links = props.links.map(OrganizationRegistrationValue.normalized)
    this.matchLinks = (props.matchLinks ?? []).map(OrganizationRegistrationValue.normalized)
    this.reason = props.reason?.trim()
    Object.freeze(this)
  }

  /** 組織を探すのに使う外部リンク。組織に足すものに、照合だけに使うものを続ける。 */
  get wantedLinks() {
    return [...this.links, ...this.matchLinks]
  }

  /**
   * 依頼の要約。受付に残し、同じ冪等キーの再送が同じ依頼かを照合する。照合だけに使う外部リンクは組織に残らないので
   * 含めない。項目の並びを変えると保存済みの要約と合わなくなる。
   */
  digest() {
    return toSha256Hex(
      JSON.stringify({
        name: this.name,
        aliases: this.aliases,
        links: this.links,
        reason: this.reason,
      }),
    )
  }

  private static normalized(this: void, link: Readonly<{ kind: string; id: string }>) {
    return {
      kind: link.kind,
      id: link.kind === "email" ? link.id.trim().toLowerCase() : link.id.trim(),
    }
  }
}
